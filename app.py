import base64
import json
import os
import subprocess
import sys
import tempfile
import threading
import mimetypes
import secrets
import math
import re
import hashlib
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import unquote
from pathlib import Path

import webview

APP_TITLE = "VidKit"


def resource_path(*parts):
    base = Path(sys._MEIPASS) if getattr(sys, "frozen", False) else Path(__file__).resolve().parent
    return base.joinpath(*parts)


FFMPEG = resource_path("bin", "ffmpeg.exe")
FFPROBE = resource_path("bin", "ffprobe.exe")
FFPLAY = resource_path("bin", "ffplay.exe")
WEB = resource_path("web")


def windows_flags():
    return subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0


class JobCancelled(Exception):
    pass



class _MediaServer:
    """Tiny localhost media server so the embedded WebView can preview arbitrary local files.

    The browser receives opaque, single-use-ish tokens rather than filesystem paths. Range
    requests are supported so HTML5 video seeking works normally.
    """
    def __init__(self):
        self.files = {}
        self.lock = threading.Lock()
        outer = self

        class Handler(BaseHTTPRequestHandler):
            server_version = "VidKitMedia/1.0"

            def log_message(self, *_args):
                return

            def do_HEAD(self):
                self._send_file(head_only=True)

            def do_GET(self):
                self._send_file(head_only=False)

            def _send_file(self, head_only=False):
                prefix = "/media/"
                if not self.path.startswith(prefix):
                    self.send_error(404)
                    return
                token = unquote(self.path[len(prefix):]).split("?", 1)[0]
                with outer.lock:
                    path = outer.files.get(token)
                if not path:
                    self.send_error(404)
                    return
                path = Path(path)
                if not path.exists() or not path.is_file():
                    self.send_error(404)
                    return
                try:
                    size = path.stat().st_size
                    ctype = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
                    start, end = 0, size - 1
                    status = 200
                    range_header = self.headers.get("Range", "")
                    if range_header.startswith("bytes="):
                        spec = range_header[6:].split(",", 1)[0].strip()
                        if "-" in spec:
                            a, b = spec.split("-", 1)
                            if a.strip():
                                start = max(0, int(a))
                            if b.strip():
                                end = min(size - 1, int(b))
                            else:
                                end = min(size - 1, start + 4 * 1024 * 1024 - 1)
                            if start > end or start >= size:
                                self.send_response(416)
                                self.send_header("Content-Range", f"bytes */{size}")
                                self.end_headers()
                                return
                            status = 206
                    length = end - start + 1
                    self.send_response(status)
                    self.send_header("Content-Type", ctype)
                    self.send_header("Content-Length", str(length))
                    self.send_header("Accept-Ranges", "bytes")
                    if status == 206:
                        self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
                    self.send_header("Cache-Control", "no-store")
                    self.end_headers()
                    if head_only:
                        return
                    with path.open("rb") as fh:
                        fh.seek(start)
                        remaining = length
                        while remaining:
                            chunk = fh.read(min(1024 * 1024, remaining))
                            if not chunk:
                                break
                            self.wfile.write(chunk)
                            remaining -= len(chunk)
                except Exception:
                    try:
                        self.send_error(500)
                    except Exception:
                        pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = int(self.server.server_address[1])

    def url_for(self, path):
        resolved = str(Path(path).expanduser().resolve())
        with self.lock:
            token = secrets.token_urlsafe(24)
            self.files[token] = resolved
        return f"http://127.0.0.1:{self.port}/media/{token}"


class Api:
    def __init__(self):
        self.window = None
        self.busy = False
        self.cancel_event = threading.Event()
        self.current_process = None
        self.process_lock = threading.Lock()
        self.media_server = _MediaServer()
        base_cfg = Path(os.environ.get("APPDATA") or (Path.home() / ".config")) / "VidKit"
        self.config_dir = base_cfg
        self.config_dir.mkdir(parents=True, exist_ok=True)
        self.settings_file = self.config_dir / "settings.json"
        self.recovery_file = self.config_dir / "recovery.vidkit"
        self.log_file = self.config_dir / "startup.log"
        self._write_log("API initialized")

    def _write_log(self, message):
        try:
            from datetime import datetime
            with self.log_file.open("a", encoding="utf-8") as fh:
                fh.write(f"[{datetime.now().isoformat(timespec='seconds')}] {message}\n")
        except Exception:
            pass

    def _read_settings(self):
        try:
            if self.settings_file.exists():
                data = json.loads(self.settings_file.read_text(encoding="utf-8"))
                return data if isinstance(data, dict) else {}
        except Exception:
            pass
        return {}

    def _write_settings(self, data):
        tmp = self.settings_file.with_suffix(".tmp")
        tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
        tmp.replace(self.settings_file)

    def _remember_project_path(self, path):
        try:
            data = self._read_settings()
            data["lastProjectPath"] = str(Path(path).resolve())
            self._write_settings(data)
        except Exception:
            pass

    def _js(self, fn, *args):
        if not self.window:
            return
        try:
            self.window.evaluate_js(f"{fn}.apply(null,{json.dumps(args)})")
        except Exception as exc:
            self._write_log(f"JavaScript bridge call failed ({fn}): {exc!r}")

    def _log(self, msg):
        if msg:
            self._js("app.addLog", str(msg))

    def _status(self, msg):
        self._js("app.setStatus", str(msg))

    def _progress(self, value, label="", detail="", speed="", eta="", processed=""):
        value = max(0, min(100, float(value)))
        self._js("app.setProgress", value, str(label))
        self._js("app.setDetailedProgress", value, str(label), str(detail), str(speed), str(eta), str(processed))

    def _done(self, ok, message, output=""):
        self.busy = False
        with self.process_lock:
            self.current_process = None
        self._progress(100 if ok else 0, "Finished" if ok else "Stopped")
        self._js("app.jobDone", bool(ok), str(message), str(output))

    def _start_job(self):
        if self.busy:
            return False
        self.busy = True
        self.cancel_event.clear()
        self._progress(0, "Starting")
        return True

    def _check_cancel(self):
        if self.cancel_event.is_set():
            raise JobCancelled("The operation was cancelled. No incomplete output was kept.")

    def run_process(self, cmd, duration=None, progress_start=0, progress_span=100, label="Processing"):
        self._check_cancel()
        # Ask FFmpeg for machine-readable progress while keeping warnings/errors visible.
        cmd = list(cmd)
        if "-progress" not in cmd:
            cmd[-1:-1] = ["-progress", "pipe:1", "-nostats"]
        self._log("$ " + " ".join(self._quote(x) for x in cmd))
        started = __import__("time").monotonic()
        p = subprocess.Popen(
            cmd,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
            creationflags=windows_flags(),
        )
        with self.process_lock:
            self.current_process = p

        lines = []
        last_ui = 0.0
        last_seconds = 0.0
        speed_text = ""
        try:
            for line in p.stdout:
                if self.cancel_event.is_set():
                    try:
                        p.terminate()
                    except Exception:
                        pass
                    raise JobCancelled("The operation was cancelled. No incomplete output was kept.")
                line = line.rstrip()
                if not line:
                    continue
                if "=" in line and not line.lstrip().startswith("http"):
                    key, value = line.split("=", 1)
                    if key in {"out_time_ms", "out_time_us", "speed", "total_size", "frame", "progress"}:
                        if key in {"out_time_ms", "out_time_us"}:
                            try:
                                seconds = float(value) / 1_000_000.0
                                last_seconds = max(last_seconds, seconds)
                                if duration and duration > 0:
                                    frac = min(1.0, seconds / duration)
                                    percent = progress_start + frac * progress_span
                                    now = __import__("time").monotonic()
                                    if now - last_ui >= 0.12:
                                        elapsed = max(0.001, now - started)
                                        rate = seconds / elapsed if elapsed else 0
                                        eta_sec = max(0, (duration - seconds) / rate) if rate > 0 else 0
                                        eta = self._format_seconds(eta_sec) if rate > 0 else "—"
                                        processed = self._format_seconds(seconds)
                                        self._progress(percent, label, f"{processed} of {self._format_seconds(duration)}", speed_text, eta, processed)
                                        last_ui = now
                            except Exception:
                                pass
                        elif key == "speed":
                            speed_text = value.replace("N/A", "")
                        elif key == "progress" and value == "end" and duration:
                            self._progress(progress_start + progress_span, label, "Finishing…", speed_text, "0:00", self._format_seconds(duration))
                        continue
                # Human-readable FFmpeg diagnostics go into the activity log.
                lines.append(line)
                self._log(line)
            rc = p.wait()
            if self.cancel_event.is_set():
                raise JobCancelled("The operation was cancelled. No incomplete output was kept.")
            return rc, "\n".join(lines)
        finally:
            with self.process_lock:
                if self.current_process is p:
                    self.current_process = None

    @staticmethod
    def _format_seconds(seconds):
        try:
            seconds = max(0, int(seconds))
        except Exception:
            return "—"
        h, rem = divmod(seconds, 3600)
        m, s = divmod(rem, 60)
        return f"{h}:{m:02d}:{s:02d}" if h else f"{m}:{s:02d}"

    @staticmethod
    def _quote(value):
        value = str(value)
        return '"' + value.replace('"', '\\"') + '"' if any(c.isspace() for c in value) else value

    def _atomic_output(self, output):
        output = Path(self._one_path(output, "output file")).resolve()
        output.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(prefix=".vidkit_", suffix=output.suffix or ".mp4", dir=str(output.parent))
        os.close(fd)
        try:
            os.remove(tmp)
        except FileNotFoundError:
            pass
        return output, Path(tmp)

    @staticmethod
    def _finalize(temp, output):
        if not temp.exists() or temp.stat().st_size < 1024:
            raise RuntimeError("FFmpeg did not produce a usable output file.")
        os.replace(str(temp), str(output))

    @staticmethod
    def _flatten_paths(value):
        """Normalize pywebview file-dialog results to a flat list of path strings."""
        if value is None:
            return []
        if isinstance(value, (str, os.PathLike)):
            return [os.fspath(value)]
        if isinstance(value, (list, tuple)):
            out = []
            for item in value:
                out.extend(Api._flatten_paths(item))
            return out
        try:
            return [os.fspath(value)]
        except TypeError:
            return []

    @staticmethod
    def _one_path(value, label="file"):
        """Accept a path or a one-item/nested dialog result and return exactly one path string."""
        paths = Api._flatten_paths(value)
        if not paths:
            raise ValueError(f"Choose a {label} first.")
        if len(paths) != 1:
            raise ValueError(f"Choose exactly one {label}.")
        return paths[0]

    def choose_files(self, multiple=True, types=("MP4 videos (*.mp4)", "All files (*.*)")):
        result = self.window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=multiple,
            file_types=types,
        )
        return self._flatten_paths(result)

    def pick_videos(self):
        return self.choose_files(True)

    def pick_audio(self):
        return self.choose_files(True, ("Audio files (*.mp3;*.wav;*.m4a;*.aac;*.ogg;*.flac)", "All files (*.*)"))

    def pick_image(self):
        return self.choose_files(True, ("Image files (*.png;*.jpg;*.jpeg;*.webp;*.bmp;*.gif)", "All files (*.*)"))

    def media_url(self, path):
        try:
            return {"ok": True, "url": self.media_server.url_for(self._one_path(path, "media file"))}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def prepare_trim_preview(self, source):
        """Build or reuse a lightweight H.264 proxy when WebView cannot play a source.

        This is only a preview cache. The final trim is always rendered from the
        original source path, not from this reduced-resolution preview.
        """
        temp = None
        try:
            source = self._one_path(source, "video")
            source_path = Path(source).expanduser().resolve()
            if not source_path.is_file():
                raise FileNotFoundError("The selected video no longer exists.")
            stat = source_path.stat()
            fingerprint = hashlib.sha256(
                f"{source_path}|{stat.st_size}|{stat.st_mtime_ns}".encode("utf-8", errors="replace")
            ).hexdigest()[:24]
            cache_dir = Path(tempfile.gettempdir()) / "VidKit" / "preview-cache"
            cache_dir.mkdir(parents=True, exist_ok=True)
            cached = cache_dir / f"{fingerprint}.mp4"
            if not cached.is_file() or cached.stat().st_size < 1024:
                cached, temp = self._atomic_output(str(cached))
                cmd = [
                    str(FFMPEG), "-y", "-hide_banner", "-loglevel", "error", "-i", str(source_path),
                    "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
                    "-vf", "scale='min(960,iw)':'min(540,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",
                    "-c:v", "libx264", "-preset", "ultrafast", "-crf", "23", "-pix_fmt", "yuv420p",
                    "-c:a", "aac", "-b:a", "96k", "-movflags", "+faststart", str(temp),
                ]
                result = subprocess.run(
                    cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                    creationflags=windows_flags(),
                )
                if result.returncode != 0:
                    raise RuntimeError(result.stderr.strip()[-3000:] or "FFmpeg could not prepare a compatible preview.")
                check = self.probe(str(temp))
                if not self.stream(check, "video") or self.duration(check) <= 0:
                    raise RuntimeError("The preview copy failed its video integrity check.")
                self._finalize(temp, cached)
                temp = None
            media = self.media_url(str(cached))
            if not media.get("ok"):
                raise RuntimeError(media.get("error") or "The preview copy could not be opened.")
            return {"ok": True, "url": media["url"]}
        except Exception as e:
            if temp:
                try:
                    temp.unlink(missing_ok=True)
                except Exception:
                    pass
            return {"ok": False, "error": str(e)}

    def pick_project(self):
        result = self.window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=False,
            file_types=("VidKit project (*.vidkit)", "JSON project (*.json)", "All files (*.*)"),
        )
        paths = self._flatten_paths(result)
        return paths[0] if paths else ""

    def save_project(self, content, suggested="Untitled.vidkit", existing_path=""):
        try:
            path = Path(str(existing_path)).expanduser() if existing_path else None
            if not path:
                try:
                    last = self._read_settings().get("lastProjectPath", "")
                    if last:
                        suggested = str(Path(last).resolve().parent / Path(str(suggested)).name)
                except Exception:
                    pass
                result = self.window.create_file_dialog(
                    webview.SAVE_DIALOG,
                    save_filename=suggested,
                    file_types=("VidKit project (*.vidkit)", "JSON project (*.json)"),
                )
                paths = self._flatten_paths(result)
                if not paths:
                    return {"ok": False, "cancelled": True}
                path = Path(paths[0])
            if not path.suffix:
                path = path.with_suffix(".vidkit")
            payload = json.loads(content) if isinstance(content, str) else content
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            self._remember_project_path(path)
            try:
                self.recovery_file.unlink(missing_ok=True)
            except Exception:
                pass
            return {"ok": True, "path": str(path)}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def last_project_path(self):
        try:
            path = self._read_settings().get("lastProjectPath", "")
            return {"ok": True, "path": str(path) if path else ""}
        except Exception as e:
            return {"ok": False, "error": str(e), "path": ""}

    def save_recovery(self, content):
        try:
            payload = json.loads(content) if isinstance(content, str) else content
            payload["recoverySavedAt"] = __import__("datetime").datetime.now().isoformat(timespec="seconds")
            tmp = self.recovery_file.with_suffix(".tmp")
            tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
            tmp.replace(self.recovery_file)
            return {"ok": True, "path": str(self.recovery_file)}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def get_recovery(self):
        try:
            if not self.recovery_file.exists():
                return {"ok": True, "exists": False}
            payload = json.loads(self.recovery_file.read_text(encoding="utf-8"))
            return {"ok": True, "exists": True, "project": payload.get("project", payload), "savedAt": payload.get("recoverySavedAt", payload.get("savedAt", ""))}
        except Exception as e:
            return {"ok": False, "exists": False, "error": str(e)}

    def clear_recovery(self):
        try:
            self.recovery_file.unlink(missing_ok=True)
            return True
        except Exception:
            return False

    def load_project(self):
        try:
            path = self.pick_project()
            if not path:
                return {"ok": False, "cancelled": True}
            payload = json.loads(Path(path).read_text(encoding="utf-8"))
            self._remember_project_path(path)
            return {"ok": True, "path": path, "project": payload}
        except Exception as e:
            return {"ok": False, "error": f"The project could not be opened.\n\n{e}"}

    def pick_one(self):
        files = self.choose_files(False)
        return files[0] if files else ""

    def save_file(self, suggested="output.mp4"):
        result = self.window.create_file_dialog(
            webview.SAVE_DIALOG,
            save_filename=suggested,
            file_types=("MP4 video (*.mp4)",),
        )
        return self._flatten_paths(result)[0] if self._flatten_paths(result) else ""

    def save_mp3(self, suggested="audio.mp3"):
        result = self.window.create_file_dialog(
            webview.SAVE_DIALOG,
            save_filename=suggested,
            file_types=("MP3 audio (*.mp3)",),
        )
        return self._flatten_paths(result)[0] if self._flatten_paths(result) else ""

    def save_png(self, suggested="thumbnail.png"):
        result = self.window.create_file_dialog(
            webview.SAVE_DIALOG,
            save_filename=suggested,
            file_types=("PNG image (*.png)",),
        )
        return self._flatten_paths(result)[0] if self._flatten_paths(result) else ""

    def probe(self, path):
        path = self._one_path(path, "video")
        cmd = [str(FFPROBE), "-v", "error", "-print_format", "json", "-show_format", "-show_streams", path]
        p = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace", creationflags=windows_flags())
        if p.returncode:
            raise RuntimeError(p.stderr.strip() or "The video could not be read. It may be incomplete or damaged.")
        return json.loads(p.stdout)

    @staticmethod
    def duration(data):
        try:
            return float(data.get("format", {}).get("duration", 0) or 0)
        except Exception:
            return 0.0

    @staticmethod
    def stream(data, kind):
        return next((s for s in data.get("streams", []) if s.get("codec_type") == kind), None)

    @staticmethod
    def fps_value(s):
        try:
            a, b = str(s or "0/1").split("/")
            return round(float(a) / float(b), 3) if float(b) else 0
        except Exception:
            return 0

    def inspect(self, path):
        try:
            path = self._one_path(path, "video")
            d = self.probe(path)
            v = self.stream(d, "video")
            a = self.stream(d, "audio")
            return {
                "ok": bool(v), "name": Path(path).name, "duration": self.duration(d),
                "width": (v or {}).get("width"), "height": (v or {}).get("height"),
                "video_codec": (v or {}).get("codec_name"), "audio_codec": (a or {}).get("codec_name"),
                "fps": self.fps_value((v or {}).get("r_frame_rate")), "size": os.path.getsize(path),
                "has_audio": bool(a),
            }
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def inspect_audio(self, path):
        try:
            path = self._one_path(path, "audio file")
            d = self.probe(path)
            a = self.stream(d, "audio")
            return {
                "ok": bool(a), "name": Path(path).name, "duration": self.duration(d),
                "audio_codec": (a or {}).get("codec_name"), "sample_rate": (a or {}).get("sample_rate"),
                "channels": (a or {}).get("channels"), "size": os.path.getsize(path),
            }
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def thumbnail_data(self, path):
        try:
            path = self._one_path(path, "video")
            with tempfile.TemporaryDirectory(prefix="vidkit_thumb_") as td:
                out = Path(td) / "thumb.jpg"
                cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "error", "-ss", "1", "-i", path, "-frames:v", "1", "-q:v", "4", str(out)]
                rc, log = self.run_process(cmd)
                if rc != 0 or not out.exists():
                    cmd[cmd.index("-ss") + 1] = "0"
                    rc, log = self.run_process(cmd)
                if rc != 0 or not out.exists():
                    return {"ok": False, "error": log[-1000:]}
                data = base64.b64encode(out.read_bytes()).decode("ascii")
                return {"ok": True, "data": "data:image/jpeg;base64," + data}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def combine(self, files, output):
        files = self._flatten_paths(files)
        output_paths = self._flatten_paths(output)
        output = output_paths[0] if output_paths else ""
        if not self._start_job():
            return {"ok": False, "error": "A job is already running."}
        if len(files) < 2 or not output:
            self.busy = False
            return {"ok": False, "error": "Choose at least two videos and an output file."}
        threading.Thread(target=self._combine_worker, args=(files, output), daemon=True).start()
        return {"ok": True}

    def _combine_worker(self, files, output):
        temp = None
        try:
            self._status("Checking every video before starting…")
            infos = []
            total_duration = 0.0
            for i, path in enumerate(files, 1):
                self._check_cancel()
                self._progress((i - 1) / len(files) * 10, "Checking videos", f"Video {i} of {len(files)}")
                d = self.probe(path)
                if not self.stream(d, "video"):
                    raise RuntimeError(f"Video {i} does not contain a readable video stream: {Path(path).name}")
                duration = self.duration(d)
                if duration <= 0:
                    raise RuntimeError(f"Video {i} has no usable duration: {Path(path).name}")
                infos.append(d)
                total_duration += duration

            output_path, temp = self._atomic_output(output)
            input_paths = {str(Path(x).resolve()).lower() for x in files}
            if str(output_path).lower() in input_paths:
                raise RuntimeError("Choose a different output filename; the original videos are intentionally protected from being overwritten.")
            same = self._compatible_for_copy(infos)

            if same:
                self._status("Compatible videos detected — using a fast quality-preserving join…")
                concat = Path(temp.parent) / (temp.name + ".txt")
                try:
                    with open(concat, "w", encoding="utf-8") as f:
                        for path in files:
                            safe = str(Path(path).resolve()).replace("'", "'\\''")
                            f.write(f"file '{safe}'\n")
                    cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning", "-f", "concat", "-safe", "0", "-i", str(concat), "-c", "copy", "-movflags", "+faststart", str(temp)]
                    rc, log = self.run_process(cmd, duration=total_duration, progress_start=10, progress_span=82, label="Combining videos")
                    if rc == 0 and temp.exists() and temp.stat().st_size >= 1024:
                        check = self.probe(str(temp))
                        if self.stream(check, "video") and self.duration(check) > 0:
                            self._progress(96, "Verifying output", "Checking the finished MP4")
                            self._finalize(temp, output_path)
                            self._status("Finished — original quality preserved.")
                            self._done(True, "Combined successfully without re-encoding. No quality was lost.", str(output_path))
                            return
                        self._log("Fast-join result failed integrity validation. Falling back to compatibility mode.")
                    else:
                        self._log("Fast join did not produce a usable result. Falling back to compatibility mode.")
                finally:
                    concat.unlink(missing_ok=True)
                    temp.unlink(missing_ok=True)

            self._status("The clips differ, so I'm making them compatible automatically…")
            output_path, temp = self._atomic_output(output)
            with tempfile.TemporaryDirectory(prefix="vidkit_norm_") as td:
                first_v = self.stream(infos[0], "video") or {}
                target_w = int(first_v.get("width") or 1280)
                target_h = int(first_v.get("height") or 720)
                max_side = 3840
                scale = min(1.0, max_side / max(target_w, target_h))
                target_w = max(2, int(round(target_w * scale / 2) * 2))
                target_h = max(2, int(round(target_h * scale / 2) * 2))
                normalized = []
                total_span = 76
                for i, (path, info) in enumerate(zip(files, infos), 1):
                    self._check_cancel()
                    self._status(f"Preparing video {i} of {len(files)}…")
                    start_pct = 10 + (i - 1) / len(files) * total_span
                    per_span = total_span / len(files)
                    out = Path(td) / f"clip_{i:04d}.mp4"
                    vf = f"scale={target_w}:{target_h}:force_original_aspect_ratio=decrease,pad={target_w}:{target_h}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1"
                    a = self.stream(info, "audio")
                    cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning", "-fflags", "+genpts", "-i", path]
                    if a:
                        cmd += ["-map", "0:v:0", "-map", "0:a:0?"]
                    else:
                        cmd += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000", "-map", "0:v:0", "-map", "1:a:0"]
                    cmd += ["-vf", vf, "-r", "30", "-c:v", "libx264", "-preset", "medium", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart", "-shortest", str(out)]
                    rc, log = self.run_process(cmd, duration=self.duration(info), progress_start=start_pct, progress_span=per_span, label=f"Preparing video {i} of {len(files)}")
                    if rc != 0 or not out.exists() or out.stat().st_size < 1024:
                        raise RuntimeError(f"Video {i} could not be prepared. The original file was not changed.\n\n{log[-2500:]}")
                    prepared = self.probe(str(out))
                    if not self.stream(prepared, "video") or self.duration(prepared) <= 0:
                        raise RuntimeError(f"Video {i} produced an invalid intermediate file. The original file was not changed.")
                    normalized.append(out)

                concat = Path(td) / "concat.txt"
                with open(concat, "w", encoding="utf-8") as f:
                    for p in normalized:
                        safe = str(p.resolve()).replace("'", "'\\''")
                        f.write(f"file '{safe}'\n")
                self._status("Joining the prepared videos…")
                cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning", "-f", "concat", "-safe", "0", "-i", str(concat), "-c", "copy", "-movflags", "+faststart", str(temp)]
                rc, log = self.run_process(cmd, duration=sum(self.duration(self.probe(str(x))) for x in normalized), progress_start=88, progress_span=9, label="Joining prepared videos")
                if rc != 0:
                    raise RuntimeError(log[-3500:] or "The final join failed.")
                if not temp.exists() or temp.stat().st_size < 1024:
                    raise RuntimeError("The final join did not produce a usable MP4.")
                self._progress(98, "Verifying output", "Checking the finished MP4")
                final_check = self.probe(str(temp))
                if not self.stream(final_check, "video") or self.duration(final_check) <= 0:
                    raise RuntimeError("The combined output failed its final integrity check.")
                self._finalize(temp, output_path)

            self._status("Finished — all clips were made compatible and combined.")
            self._done(True, "Combined successfully. Some clips were re-encoded automatically so they could be joined reliably.", str(output_path))
        except JobCancelled as e:
            if temp:
                temp.unlink(missing_ok=True)
            self._done(False, str(e), "")
        except Exception as e:
            if temp:
                temp.unlink(missing_ok=True)
            self._done(False, f"Could not combine the videos. Your original files were left untouched.\n\n{e}", "")

    def _compatible_for_copy(self, infos):
        if not infos:
            return False
        def signature(d):
            v, a = self.stream(d, "video"), self.stream(d, "audio")
            return (
                (v or {}).get("codec_name"), (v or {}).get("width"), (v or {}).get("height"),
                self.fps_value((v or {}).get("r_frame_rate")), (v or {}).get("pix_fmt"),
                (a or {}).get("codec_name"), (a or {}).get("sample_rate"), (a or {}).get("channels"),
            )
        first = signature(infos[0])
        return all(signature(x) == first for x in infos[1:])

    def trim_video(self, source, output, start, end, mode="fast"):
        """Trim a video quickly with stream copy, or accurately by re-encoding.

        Fast mode copies compressed audio/video packets into a new MP4 without
        decoding or encoding them. Cuts therefore land near keyframe boundaries.
        Re-encode mode rebuilds the selected range for more accurate cut points.
        The original file is never modified.
        """
        try:
            source = self._one_path(source, "video")
            output = self._one_path(output, "output file")
            if Path(output).suffix.lower() != ".mp4":
                raise ValueError("Choose an .mp4 filename for the trimmed output.")
            start = float(start)
            end = float(end)
            mode = str(mode or "fast").strip().lower()
            if mode not in {"fast", "reencode"}:
                raise ValueError("Choose Fast trim or Full re-encode.")
            if not (math.isfinite(start) and math.isfinite(end)):
                raise ValueError("The trim points must be valid times.")
            if start < 0 or end <= start:
                raise ValueError("The end point must be after the start point.")
            if not Path(source).is_file():
                raise FileNotFoundError("The selected source video no longer exists.")
            if Path(source).resolve() == Path(output).resolve():
                raise ValueError("Choose a different output filename; the original video is protected from being overwritten.")
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if not self._start_job():
            return {"ok": False, "error": "Another video operation is already running."}
        threading.Thread(target=self._trim_worker, args=(source, output, start, end, mode), daemon=True).start()
        return {"ok": True}

    def _trim_worker(self, source, output, start, end, mode="fast"):
        temp = None
        try:
            self._status("Checking the source video…")
            info = self.probe(source)
            if not self.stream(info, "video"):
                raise RuntimeError("No readable video stream was found in the source file.")
            source_duration = self.duration(info)
            if source_duration <= 0:
                raise RuntimeError("The source video has no usable duration.")
            if start >= source_duration:
                raise RuntimeError("The trim start is at or beyond the end of the video.")
            end = min(end, source_duration)
            selected_duration = end - start
            video = self.stream(info, "video") or {}
            fps = self.fps_value(video.get("avg_frame_rate") or video.get("r_frame_rate"))
            min_duration = min(0.05, 1.0 / fps if fps > 0 else 0.05)
            if selected_duration < min_duration * 0.45:
                raise RuntimeError("The selected range is too short to contain a reliable video frame. Extend the start/end points slightly.")

            output_path, temp = self._atomic_output(output)
            if output_path.resolve() == Path(source).resolve():
                raise RuntimeError("Choose a different output filename; the original video is intentionally protected from being overwritten.")

            if mode == "fast":
                self._status("Fast trimming — copying the selected video without re-encoding…")
                self._progress(8, "Fast trim", f"Copying {self._format_seconds(selected_duration)} of video")
                # Stream copy avoids decoding/encoding and is usually much faster than
                # playback speed. The actual cut can snap to a nearby keyframe.
                cmd = [
                    str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning",
                    "-ss", f"{start:.9f}", "-i", source,
                    "-t", f"{selected_duration:.9f}",
                    "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
                    "-c", "copy", "-avoid_negative_ts", "make_zero", str(temp),
                ]
                label = "Fast trim"
            else:
                self._status("Full re-encode — preparing a precise cut…")
                self._progress(8, "Preparing re-encode", f"Keeping {self._format_seconds(selected_duration)} of video")
                # Use a real one-frame test to select GPU encoding only when this
                # machine's driver/device can initialize it. Otherwise use fast CPU.
                hardware = self._probe_hardware_encoder()
                encode_common = [
                    str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning",
                    "-ss", f"{start:.9f}", "-i", source,
                    "-t", f"{selected_duration:.9f}",
                    "-map", "0:v:0", "-map", "0:a:0?", "-sn", "-dn",
                ]
                audio_common = [
                    "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k",
                    "-movflags", "+faststart", "-avoid_negative_ts", "make_zero", str(temp),
                ]
                if hardware:
                    encoder_name, encoder_options = hardware
                    cmd = encode_common + ["-c:v", encoder_name, *encoder_options] + audio_common
                    label = f"Full re-encode ({encoder_name})"
                    self._status(f"Full re-encode — using {encoder_name} hardware acceleration…")
                    self._progress(8, "NVIDIA RTX hardware trim", "Using NVIDIA NVENC where supported")
                else:
                    encoder_name = "CPU (libx264)"
                    cmd = encode_common + ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "0"] + audio_common
                    label = "Full re-encode (CPU)"
                    self._status("NVIDIA NVENC is unavailable; using CPU encoding. Integrated GPUs are never used for export.")
            rc, log = self.run_process(
                cmd, duration=selected_duration, progress_start=8,
                progress_span=82, label=label,
            )
            if rc != 0 and mode == "reencode" and hardware:
                if temp:
                    temp.unlink(missing_ok=True)
                self._status("NVIDIA NVENC could not render this file. Retrying with CPU encoding; integrated GPUs are never used.")
                self._progress(10, "Switching to CPU encoding", "Your trim points and source file are unchanged")
                cpu_cmd = encode_common + ["-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-threads", "0"] + audio_common
                rc_cpu, cpu_log = self.run_process(
                    cpu_cmd, duration=selected_duration, progress_start=8,
                    progress_span=82, label="Full re-encode (CPU fallback)",
                )
                log = (log + "\nHardware encoder failed; CPU fallback log:\n" + cpu_log).strip()
                rc = rc_cpu
                label = "Full re-encode (CPU fallback)"
            if rc != 0:
                if mode == "fast":
                    raise RuntimeError(
                        "Fast trim could not copy this video's streams into an MP4. "
                        "Choose Full re-encode instead.\n\n" + (log[-2500:] or "FFmpeg could not copy these streams.")
                    )
                raise RuntimeError(log[-4500:] or "FFmpeg could not trim this video.")

            self._status("Checking the new MP4…")
            check = self.probe(str(temp))
            actual_duration = self.duration(check)
            if not self.stream(check, "video") or actual_duration <= 0:
                raise RuntimeError("The trimmed file did not pass the video integrity check.")
            # Stream-copy trims can inherit keyframe/timestamp rounding; precise mode
            # must stay very close to the requested range.
            if mode == "reencode":
                tolerance = max(0.35, selected_duration * 0.06)
            else:
                tolerance = max(5.0, min(30.0, selected_duration * 0.02))
            if abs(actual_duration - selected_duration) > tolerance:
                raise RuntimeError(
                    "The exported duration differs too much from the selected range. "
                    + ("Try Full re-encode for a more precise cut." if mode == "fast" else "Please try the trim again.")
                )
            self._finalize(temp, output_path)
            temp = None
            self._status("Finished — your trimmed video is ready.")
            if mode == "fast":
                message = "Fast trim finished. The video was copied without re-encoding, so quality was preserved. The cut may be slightly offset from the chosen points."
            else:
                used = str(label).replace("Full re-encode", "").strip(" ()") or "CPU encoder"
                message = f"Full re-encode finished using {used}. The new MP4 was checked, and the cut follows your chosen points much more closely. Your original video was left untouched."
            self._done(True, message, str(output_path))
        except JobCancelled as e:
            if temp:
                temp.unlink(missing_ok=True)
            self._done(False, str(e), "")
        except Exception as e:
            if temp:
                temp.unlink(missing_ok=True)
            self._done(False, f"Trimming failed. Your original video was left untouched.\n\n{e}", "")

    def reencode(self, source, output, quality="balanced"):
        try:
            source = self._one_path(source, "video")
            output = self._one_path(output, "output file")
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if not self._start_job():
            return {"ok": False, "error": "A job is already running."}
        threading.Thread(target=self._reencode_worker, args=(source, output, quality), daemon=True).start()
        return {"ok": True}

    def _reencode_worker(self, source, output, quality):
        temp = None
        try:
            self._status("Checking the source video…")
            info = self.probe(source)
            if not self.stream(info, "video"):
                raise RuntimeError("No readable video stream was found.")
            output_path, temp = self._atomic_output(output)
            if str(output_path).lower() == str(Path(source).resolve()).lower():
                raise RuntimeError("Choose a different output filename; the original video is intentionally protected from being overwritten.")
            crf = {"high": "18", "balanced": "21", "small": "25"}.get(quality, "21")
            a = self.stream(info, "audio")
            self._status("Preparing a fresh MP4 — checking NVIDIA RTX encoding…")
            self._progress(8, "Preparing encoder", "Checking NVIDIA NVENC; integrated GPUs are not used")

            def build_reencode_command(video_encoder_args):
                cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning",
                       "-fflags", "+genpts", "-i", source, "-map", "0:v:0"]
                if a:
                    cmd += ["-map", "0:a:0?"]
                else:
                    cmd += ["-f", "lavfi", "-i", "anullsrc=channel_layout=stereo:sample_rate=48000",
                            "-map", "1:a:0", "-shortest"]
                return cmd + [*video_encoder_args, "-pix_fmt", "yuv420p", "-c:a", "aac",
                              "-b:a", "192k", "-ar", "48000", "-ac", "2",
                              "-movflags", "+faststart", "-avoid_negative_ts", "make_zero",
                              "-map_metadata", "-1",
                              "-metadata", "comment=Edited with VidKit",
                              "-metadata", "encoder=VidKit", str(temp)]

            hw = self._probe_hardware_encoder()
            if hw:
                encoder_name, encoder_options = hw
                encoder_options = list(encoder_options)
                if "-cq" in encoder_options:
                    encoder_options[encoder_options.index("-cq") + 1] = crf
                cmd = build_reencode_command(["-c:v", encoder_name, *encoder_options])
                self._status("Re-encoding with NVIDIA RTX NVENC…")
                self._progress(12, "NVIDIA RTX encoding", "Using the fastest NVENC preset")
                rc, log = self.run_process(cmd, duration=self.duration(info), progress_start=12,
                                           progress_span=83, label="Re-encoding (NVIDIA NVENC)")
                if rc != 0:
                    if temp:
                        temp.unlink(missing_ok=True)
                    self._status("NVIDIA NVENC failed for this file. Retrying on the CPU; integrated GPUs are never used.")
                    cmd = build_reencode_command(["-c:v", "libx264", "-preset", "veryfast",
                                                  "-crf", crf, "-threads", "0"])
                    rc, cpu_log = self.run_process(cmd, duration=self.duration(info), progress_start=12,
                                                   progress_span=83, label="Re-encoding (CPU fallback)")
                    log = (log + "\nNVIDIA NVENC failed; CPU fallback log:\n" + cpu_log).strip()
                    encoder_name = "CPU fallback"
            else:
                encoder_name = "CPU (libx264)"
                self._status("NVIDIA NVENC is unavailable; using CPU encoding. Integrated GPUs are never used for export.")
                cmd = build_reencode_command(["-c:v", "libx264", "-preset", "veryfast",
                                              "-crf", crf, "-threads", "0"])
                rc, log = self.run_process(cmd, duration=self.duration(info), progress_start=12,
                                           progress_span=83, label="Re-encoding (CPU)")
            if rc != 0:
                raise RuntimeError(log[-4500:] or "FFmpeg could not re-encode this video.")
            self._finalize(temp, output_path)
            check = self.probe(str(output_path))
            if not self.stream(check, "video") or self.duration(check) <= 0:
                output_path.unlink(missing_ok=True)
                raise RuntimeError("The new file did not pass its final integrity check.")
            self._status(f"Finished — a clean replacement file has been created ({encoder_name}).")
            self._done(True, f"Re-encoding finished using {encoder_name}. Your original file was not changed.", str(output_path))
        except JobCancelled as e:
            if temp: temp.unlink(missing_ok=True)
            self._done(False, str(e), "")
        except Exception as e:
            if temp: temp.unlink(missing_ok=True)
            self._done(False, f"Re-encoding failed. Your original file was left untouched.\n\n{e}", "")

    def extract_mp3(self, source, output):
        try:
            source = self._one_path(source, "video")
            output = self._one_path(output, "output file")
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if not self._start_job():
            return {"ok": False, "error": "A job is already running."}
        threading.Thread(target=self._audio_worker, args=(source, output), daemon=True).start()
        return {"ok": True}

    def _audio_worker(self, source, output):
        temp = None
        try:
            output_path, temp = self._atomic_output(output)
            self._status("Extracting the audio…")
            cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning", "-i", source, "-vn", "-c:a", "libmp3lame", "-q:a", "2", str(temp)]
            rc, log = self.run_process(cmd, duration=self.duration(self.probe(source)), progress_start=8, progress_span=88, label="Extracting audio")
            if rc != 0: raise RuntimeError(log[-3000:] or "Audio extraction failed.")
            self._finalize(temp, output_path)
            self._done(True, "Audio saved successfully as MP3.", str(output_path))
        except Exception as e:
            if temp: temp.unlink(missing_ok=True)
            self._done(False, str(e), "")

    def thumbnail(self, source, output):
        try:
            source = self._one_path(source, "video")
            output = self._one_path(output, "output file")
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if not self._start_job():
            return {"ok": False, "error": "A job is already running."}
        threading.Thread(target=self._thumbnail_worker, args=(source, output), daemon=True).start()
        return {"ok": True}

    def _thumbnail_worker(self, source, output):
        temp = None
        try:
            output_path, temp = self._atomic_output(output)
            self._status("Creating a thumbnail…")
            cmd = [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning", "-ss", "1", "-i", source, "-frames:v", "1", "-q:v", "2", str(temp)]
            rc, log = self.run_process(cmd, duration=self.duration(self.probe(source)), progress_start=8, progress_span=88, label="Creating thumbnail")
            if rc != 0 or not temp.exists():
                cmd[cmd.index("-ss") + 1] = "0"
                rc, log = self.run_process(cmd)
            if rc != 0: raise RuntimeError(log[-2500:] or "Could not create thumbnail.")
            self._finalize(temp, output_path)
            self._done(True, "Thumbnail created successfully.", str(output_path))
        except Exception as e:
            if temp: temp.unlink(missing_ok=True)
            self._done(False, str(e), "")

    def file_exists(self, path):
        try:
            p = Path(self._one_path(path, "media file")).expanduser()
            return {"ok": True, "exists": p.exists() and p.is_file()}
        except Exception as e:
            return {"ok": False, "exists": False, "error": str(e)}

    def pick_media_file(self):
        result = self.window.create_file_dialog(
            webview.OPEN_DIALOG,
            allow_multiple=False,
            # Windows' native file picker can reject a single filter containing
            # many wildcard patterns. Give it one pattern per filter instead.
            file_types=(
                "MP4 video (*.mp4)",
                "MOV video (*.mov)",
                "MKV video (*.mkv)",
                "WebM video (*.webm)",
                "AVI video (*.avi)",
                "M4V video (*.m4v)",
                "MP3 audio (*.mp3)",
                "WAV audio (*.wav)",
                "M4A audio (*.m4a)",
                "AAC audio (*.aac)",
                "OGG audio (*.ogg)",
                "FLAC audio (*.flac)",
                "PNG image (*.png)",
                "JPEG image (*.jpg)",
                "JPEG image (*.jpeg)",
                "WebP image (*.webp)",
                "BMP image (*.bmp)",
                "GIF image (*.gif)",
                "All files (*.*)",
            ),
        )
        paths = self._flatten_paths(result)
        return paths[0] if paths else ""

    def waveform_data(self, path, points=120):
        try:
            path = self._one_path(path, "media file")
            if not Path(path).exists():
                return {"ok": False, "error": "The media file no longer exists."}
            points = max(80, min(420, int(points or 240)))
            # A modest sample rate keeps this quick even for multi-hour music while
            # still preserving enough detail for a smooth editor waveform.
            cmd = [str(FFMPEG), "-hide_banner", "-loglevel", "error", "-i", path, "-vn", "-ac", "1", "-ar", "1200", "-f", "s16le", "pipe:1"]
            p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, creationflags=windows_flags())
            data = bytearray()
            limit = 16 * 1024 * 1024
            while len(data) < limit:
                chunk = p.stdout.read(256 * 1024)
                if not chunk:
                    break
                data.extend(chunk)
            try:
                rc = p.wait(timeout=4)
            except subprocess.TimeoutExpired:
                p.kill(); rc = p.wait()
            if rc not in (0,):
                err = p.stderr.read().decode("utf-8", "replace") if p.stderr else ""
                return {"ok": False, "error": err[-1200:] or "Waveform generation failed."}
            usable = len(data) - (len(data) % 2)
            if usable <= 0:
                return {"ok": False, "error": "No audio samples were available."}
            raw = memoryview(data[:usable]).cast("h")
            total = len(raw)
            block = max(1, total // points)
            values = []
            for i in range(points):
                a = i * block
                b = total if i == points - 1 else min(total, (i + 1) * block)
                if a >= b:
                    values.append(0.0)
                    continue
                span = b - a
                stride = max(1, span // 1100)
                peak = 0
                energy = 0.0
                count = 0
                for j in range(a, b, stride):
                    amp = abs(int(raw[j])) / 32768.0
                    if amp > peak:
                        peak = amp
                    energy += amp * amp
                    count += 1
                rms = (energy / max(1, count)) ** 0.5
                # RMS keeps quiet passages visible; peak retains transients.
                values.append(0.72 * rms + 0.28 * peak)
            # Normalize per clip so a quiet recording still makes sensible use of the
            # available track height. The 95th percentile avoids one transient from
            # crushing the rest of the waveform.
            ordered = sorted(values)
            ref = ordered[min(len(ordered) - 1, max(0, int(len(ordered) * 0.95)))] if ordered else 1.0
            ref = max(ref, 1e-5)
            normalized = [round(max(0.035, min(1.0, v / ref)), 4) for v in values]
            # Small moving average makes the curve pleasant to read without erasing
            # the shape of speech/music.
            smooth = []
            for i in range(len(normalized)):
                a = normalized[max(0, i - 1)]
                b = normalized[i]
                c = normalized[min(len(normalized) - 1, i + 1)]
                smooth.append(round((a + 2 * b + c) / 4.0, 4))
            return {"ok": True, "points": smooth}
        except Exception as e:
            return {"ok": False, "error": str(e)}

    def _probe_hardware_encoder(self):
        """Probe NVIDIA NVENC only; never select Intel Quick Sync or AMD AMF.

        On hybrid-graphics laptops those encoders may route work to the integrated
        GPU. h264_nvenc with -gpu 0 asks FFmpeg's NVENC backend to use its first
        NVIDIA-capable adapter (the RTX 3050 on the target laptop). If it is not
        usable, callers intentionally fall back to CPU/libx264, not another GPU.
        """
        if hasattr(self, "_hardware_encoder_cache"):
            return self._hardware_encoder_cache

        try:
            listing = subprocess.run(
                [str(FFMPEG), "-hide_banner", "-encoders"], capture_output=True,
                text=True, encoding="utf-8", errors="replace", timeout=8,
                creationflags=windows_flags(),
            )
            encoder_listing = (listing.stdout or "") + (listing.stderr or "")
        except Exception:
            encoder_listing = ""

        # NVIDIA-only. Do not add h264_qsv or h264_amf here: on this laptop we
        # explicitly prefer the RTX 3050 and must never route export to the iGPU.
        if not re.search(r"\bh264_nvenc\b", encoder_listing):
            self._hardware_encoder_error = "The bundled FFmpeg does not list h264_nvenc."
            self._hardware_encoder_cache = None
            return None

        # NVIDIA-only compatibility matrix. Some FFmpeg/NVENC builds reject the
        # explicit GPU index or newer p1 preset; try alternate NVIDIA device
        # selection and preset spellings, never QSV or AMF.
        attempts = (
            ["-gpu", "0", "-preset", "p1", "-rc", "vbr", "-cq", "22", "-b:v", "0"],
            ["-gpu", "any", "-preset", "p1", "-rc", "vbr", "-cq", "22", "-b:v", "0"],
            ["-gpu", "0", "-preset", "fast", "-rc", "vbr", "-cq", "22", "-b:v", "0"],
            ["-gpu", "any", "-preset", "fast", "-rc", "vbr", "-cq", "22", "-b:v", "0"],
            ["-gpu", "any", "-rc", "vbr", "-cq", "22", "-b:v", "0"],
        )
        failures = []
        for args in attempts:
            try:
                probe = subprocess.run(
                    [str(FFMPEG), "-hide_banner", "-loglevel", "error", "-f", "lavfi",
                     "-i", "color=c=black:s=128x128:r=1:d=1", "-frames:v", "1",
                     "-an", "-pix_fmt", "yuv420p", "-c:v", "h264_nvenc", *args,
                     "-f", "null", "-"],
                    capture_output=True, text=True, encoding="utf-8", errors="replace",
                    timeout=12, creationflags=windows_flags(),
                )
                if probe.returncode == 0:
                    self._hardware_encoder_error = ""
                    self._hardware_encoder_cache = ("h264_nvenc", args)
                    return self._hardware_encoder_cache
                detail = (probe.stderr or probe.stdout or "").strip()
                if detail:
                    failures.append(detail[-600:])
            except Exception as exc:
                failures.append(str(exc))
        self._hardware_encoder_error = failures[-1] if failures else "NVIDIA NVENC could not be initialized."
        self._hardware_encoder_cache = None
        return None

    def export_project(self, project_json, output):
        try:
            payload = json.loads(project_json) if isinstance(project_json, str) else project_json
            output = self._one_path(output, "output file")
        except Exception as e:
            return {"ok": False, "error": str(e)}
        if not self._start_job():
            return {"ok": False, "error": "Another media job is already running."}
        threading.Thread(target=self._export_worker, args=(payload, output), daemon=True).start()
        return {"ok": True}

    def _export_worker(self, payload, output):
        temp = None
        text_temp_dir = None
        try:
            project = payload.get("project", payload) if isinstance(payload, dict) else {}
            tracks = project.get("tracks") or []
            clips = project.get("clips") or []
            visual_clips = [c for c in clips if c.get("type", "video") in {"video", "image"}]
            if not visual_clips:
                raise RuntimeError("Add at least one video or image before exporting.")
            missing = [c for c in clips if c.get("type") in {"video", "audio", "image"} and (not c.get("path") or not Path(str(c.get("path"))).exists())]
            if missing:
                raise RuntimeError(f"{len(missing)} media item(s) are missing. Relink them before exporting.")
            total_duration = max(0.1, max(float(c.get("start", 0) or 0) + float(c.get("duration", 0) or 0) for c in clips))
            first_visual = next((c for c in visual_clips if c.get("type") == "video"), visual_clips[0])
            if first_visual.get("type") == "image":
                # PNG/JPEG dimensions are inexpensive to read via ffprobe just like video streams.
                first_info = self.probe(str(first_visual["path"]))
            else:
                first_info = self.probe(str(first_visual["path"]))
            first_v = self.stream(first_info, "video") or {}
            tw, th = int(first_v.get("width") or 1280), int(first_v.get("height") or 720)
            scale = min(1.0, 3840 / max(tw, th))
            tw, th = max(2, int(round(tw * scale / 2) * 2)), max(2, int(round(th * scale / 2) * 2))
            fps = self.fps_value(first_v.get("avg_frame_rate") or first_v.get("r_frame_rate")) or 30.0
            fps = max(10.0, min(120.0, float(fps)))
            preview_width = max(1.0, float(payload.get("previewWidth", 1280) or 1280)) if isinstance(payload, dict) else 1280.0
            preview_height = max(1.0, float(payload.get("previewHeight", 720) or 720)) if isinstance(payload, dict) else 720.0
            text_output_scale = min(tw / preview_width, th / preview_height)
            text_temp_dir = Path(tempfile.mkdtemp(prefix="vidkit_text_"))
            output_path, temp = self._atomic_output(output)
            source_paths = {str(Path(c["path"]).resolve()).lower() for c in clips if c.get("path")}
            if str(output_path).lower() in source_paths:
                raise RuntimeError("Choose a different output filename; an original source cannot be overwritten.")

            inputs = []
            entries = []
            media_index = 0
            self._status("Preparing your edited timeline…")
            for c in clips:
                kind = c.get("type", "video")
                if kind not in {"video", "audio", "image"}:
                    continue
                path = str(c["path"])
                src_start = max(0.0, float(c.get("sourceStart", 0) or 0))
                dur = max(0.05, float(c.get("duration", 0) or 0))
                if kind == "image":
                    inputs += ["-loop", "1", "-t", f"{dur:.6f}", "-i", path]
                    audio = False
                else:
                    inputs += ["-ss", f"{src_start:.6f}", "-t", f"{dur:.6f}", "-i", path]
                    info = self.probe(path)
                    audio = bool(self.stream(info, "audio")) if kind == "video" else True
                timeline = max(0.0, float(c.get("start", 0) or 0))
                entries.append((media_index, c, kind, audio, dur, timeline))
                media_index += 1

            filters = []
            visual_entries = []
            audio_labels = []
            for idx, c, kind, has_audio, dur, timeline in entries:
                if kind in {"video", "image"}:
                    label = f"v{len(visual_entries)}"
                    visual_entries.append((label, c, idx))
                    tr = c.get("transform") or {}
                    scale_v = max(0.1, min(5.0, float(tr.get("scale", 1) or 1)))
                    rot = float(tr.get("rotation", 0) or 0)
                    dx = (float(tr.get("x", 0) or 0) / 100.0) * tw
                    dy = (float(tr.get("y", 0) or 0) / 100.0) * th
                    # FFmpeg overlay inputs must use timeline timestamps, not clip-local
                    # timestamps. Without the offset, a clip starting later than t=0 has
                    # already reached EOF by the time its overlay enable window opens.
                    # This was the reason only the first visual clip reliably appeared.
                    timeline_pts = f"PTS-STARTPTS+{timeline:.6f}/TB"
                    if kind == "image":
                        chain = f"[{idx}:v:0]setpts={timeline_pts},format=rgba,scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=rgba"
                    else:
                        chain = f"[{idx}:v:0]setpts={timeline_pts},format=rgba,scale={tw}:{th}:force_original_aspect_ratio=decrease,pad={tw}:{th}:(ow-iw)/2:(oh-ih)/2:color=black@0,format=rgba"
                    if abs(scale_v - 1.0) > 0.001:
                        # Scaling a padded full-frame layer around its own center is
                        # intentional; the later overlay centers the scaled layer on the
                        # output canvas. Force RGBA on both sides so pad/scale cannot
                        # silently discard the alpha channel.
                        chain += f",format=rgba,scale=ceil(iw*{scale_v:.6f}/2)*2:ceil(ih*{scale_v:.6f}/2)*2:flags=lanczos,format=rgba"
                    if abs(rot) > 0.01:
                        # 'none' asks rotate to keep the transparent background when the
                        # input has alpha; this avoids a black/opaque rectangle at the
                        # corners of a rotated image/video layer.
                        chain += f",format=rgba,rotate={rot}*PI/180:c=none:ow=rotw(iw):oh=roth(ih):bilinear=1,format=rgba"
                    fi = max(0.0, min(dur * 0.45, float(c.get("fadeIn", 0) or 0)))
                    fo = max(0.0, min(dur * 0.45, float(c.get("fadeOut", 0) or 0)))
                    if fi > 0.001:
                        chain += f",fade=t=in:st=0:d={fi:.6f}:alpha=1"
                    if fo > 0.001:
                        chain += f",fade=t=out:st={max(0.0, dur-fo):.6f}:d={fo:.6f}:alpha=1"
                    chain += f",format=rgba[{label}]"
                    filters.append(chain)
                if kind == "video" and has_audio:
                    al = f"a{len(audio_labels)}"
                    audio_labels.append(al)
                    volume = max(0.0, min(4.0, float(c.get("volume", 1) or 0)))
                    chain = f"[{idx}:a:0]atrim=0:{dur:.6f},asetpts=PTS-STARTPTS,volume={volume:.4f}"
                    fi = max(0.0, min(dur * 0.45, float(c.get("fadeIn", 0) or 0)))
                    fo = max(0.0, min(dur * 0.45, float(c.get("fadeOut", 0) or 0)))
                    if fi > 0.001:
                        chain += f",afade=t=in:st=0:d={fi:.6f}"
                    if fo > 0.001:
                        chain += f",afade=t=out:st={max(0.0, dur-fo):.6f}:d={fo:.6f}"
                    chain += f",adelay={int(timeline*1000)}:all=1[{al}]"
                    filters.append(chain)
                elif kind == "audio":
                    al = f"a{len(audio_labels)}"
                    audio_labels.append(al)
                    volume = max(0.0, min(4.0, float(c.get("volume", 1) or 0)))
                    chain = f"[{idx}:a:0]atrim=0:{dur:.6f},asetpts=PTS-STARTPTS,volume={volume:.4f}"
                    fi = max(0.0, min(dur * 0.45, float(c.get("fadeIn", 0) or 0)))
                    fo = max(0.0, min(dur * 0.45, float(c.get("fadeOut", 0) or 0)))
                    if fi > 0.001:
                        chain += f",afade=t=in:st=0:d={fi:.6f}"
                    if fo > 0.001:
                        chain += f",afade=t=out:st={max(0.0, dur-fo):.6f}:d={fo:.6f}"
                    chain += f",adelay={int(timeline*1000)}:all=1[{al}]"
                    filters.append(chain)

            base = "base0"
            filters.append(f"color=c=black:s={tw}x{th}:r={fps:.6f},trim=duration={total_duration:.6f},setpts=PTS-STARTPTS[{base}]")
            ordered_video_tracks = [t for t in tracks if t.get("type") == "video"]
            track_order = {t.get("id"): i for i, t in enumerate(ordered_video_tracks)}
            # track 0 is visually highest, so it is composited last.
            visual_sorted = sorted(visual_entries, key=lambda item: (-track_order.get(item[1].get("trackId"), 0), float(item[1].get("start", 0) or 0), item[2]))
            current = base
            for n, (label, c, _) in enumerate(visual_sorted):
                out = f"vo{n}"
                st = max(0.0, float(c.get("start", 0) or 0))
                en = st + max(.05, float(c.get("duration", 0) or 0))
                tr = c.get("transform") or {}
                dx = (float(tr.get("x", 0) or 0) / 100.0) * tw
                dy = (float(tr.get("y", 0) or 0) / 100.0) * th
                filters.append(f"[{current}][{label}]overlay=x='(W-w)/2+{dx:.3f}':y='(H-h)/2+{dy:.3f}':eof_action=pass:enable='between(t,{st:.6f},{en:.6f})'[{out}]")
                current = out

            # Text is rendered on its own transparent canvas so scale and rotation
            # affect the text object itself, not the entire video frame. textfile avoids
            # FFmpeg escaping bugs with punctuation, percent signs, Unicode and newlines.
            fontfile = str((WEB / "fonts" / "FiraSans-Regular.ttf")).replace("\\", "/").replace(":", "\\:")
            text_clips = [c for c in clips if c.get("type") == "text"]
            for n, c in enumerate(text_clips):
                text_content = str(c.get("text") if c.get("text") is not None else c.get("name") or "Text")
                text_file = text_temp_dir / f"text_{n}.txt"
                text_file.write_text(text_content, encoding="utf-8")
                text_file_ff = str(text_file.resolve()).replace("\\", "/").replace(":", "\\:").replace("'", "\\'").replace(",", "\\,").replace("[", "\\[").replace("]", "\\]")
                st = max(0.0, float(c.get("start", 0) or 0))
                en = st + max(.05, float(c.get("duration", 0) or 0))
                tr = c.get("transform") or {}
                base_size = max(8.0, min(240.0, float(c.get("fontSize", 42) or 42)))
                text_scale = max(.1, min(5.0, float(tr.get("scale", 1) or 1)))
                size = max(4.0, min(1000.0, base_size * text_output_scale * text_scale))
                color = str(c.get("color") or "#ffffff").strip()
                if not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
                    color = "#ffffff"
                color = color.replace("#", "0x")
                alpha = max(0.0, min(1.0, float(c.get("opacity", 1) if c.get("opacity") is not None else 1)))
                # The text layer is a full-frame transparent canvas with its text centered.
                # Its transform x/y are translations of that entire canvas; placing the canvas
                # itself at x/y (rather than putting a small text box there) keeps text visible.
                x = (float(tr.get("x", c.get("x", 0)) or 0) / 100.0) * tw
                y = (float(tr.get("y", c.get("y", 0)) or 0) / 100.0) * th
                rotation = float(tr.get("rotation", 0) or 0)
                layer = f"textlayer{n}"
                # Render text on a frame-sized transparent canvas. Rotate within the same
                # canvas bounds so the layer remains frame-sized; then translate the canvas
                # by x/y. Expanding the rotated canvas to its diagonal made overlay's
                # (W-w)/2 centering negative and shifted/cropped the text on export.
                filters.append(
                    f"color=c=black@0:s={tw}x{th}:r={fps:.6f}:d={total_duration:.6f},format=rgba,"
                    f"drawtext=fontfile='{fontfile}':textfile='{text_file_ff}':expansion=none:"
                    f"fontsize={size:.4f}:fontcolor={color}@{alpha:.4f}:x='(w-text_w)/2':y='(h-text_h)/2',"
                    f"rotate={rotation:.6f}*PI/180:c=black@0:ow=iw:oh=ih,format=rgba[{layer}]"
                )
                out = f"txt{n}"
                # [layer] is a full-frame transparent canvas; x/y are translation offsets
                # relative to its original top-left. Do not subtract half the text dimensions
                # or the rendered caption will be clipped when moved or rotated.
                filters.append(
                    f"[{current}][{layer}]overlay=x='(W-w)/2+{x:.3f}':y='(H-h)/2+{y:.3f}':eof_action=pass:"
                    f"enable='between(t,{st:.6f},{en:.6f})'[{out}]"
                )
                current = out

            if audio_labels:
                mix = "".join(f"[{x}]" for x in audio_labels)
                filters.append(f"{mix}amix=inputs={len(audio_labels)}:duration=longest:dropout_transition=0,apad,aresample=48000,atrim=duration={total_duration:.6f}[amix]")
            else:
                filters.append(f"anullsrc=r=48000:cl=stereo,atrim=duration={total_duration:.6f}[amix]")

            def build_export_command(encoder_args):
                return [str(FFMPEG), "-y", "-hide_banner", "-loglevel", "warning"] + inputs + [
                    "-filter_complex", ";".join(filters),
                    "-map", f"[{current}]", "-map", "[amix]",
                    *encoder_args, "-pix_fmt", "yuv420p",
                    "-r", f"{fps:.6f}", "-fps_mode", "cfr",
                    "-c:a", "aac", "-b:a", "192k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart",
                    # Do not inherit title/artist metadata from the source MP3 or video.
                    # Tag the finished render as created with VidKit instead.
                    "-map_metadata", "-1",
                    "-metadata", "title=Edited with VidKit",
                    "-metadata", "artist=VidKit",
                    "-metadata", "comment=Edited with VidKit",
                    "-metadata", "encoder=VidKit",
                    "-t", f"{total_duration:.6f}", str(temp)
                ]

            hw = self._probe_hardware_encoder() if (payload.get("hardwareAcceleration", "auto") != "off" if isinstance(payload, dict) else True) else None
            if hw:
                encoder_name, encoder_options = hw
                self._status("Exporting with NVIDIA RTX NVENC…")
                self._progress(2, "NVIDIA RTX hardware export", "Encoding with NVIDIA NVENC (not Intel integrated graphics)")
                cmd = build_export_command(["-c:v", encoder_name, *encoder_options])
                rc, log = self.run_process(cmd, duration=total_duration, progress_start=3, progress_span=94, label="Exporting (GPU)")
                if rc != 0:
                    # Hardware can initialize successfully but reject a particular project/filter.
                    if temp:
                        temp.unlink(missing_ok=True)
                    self._status("NVIDIA NVENC could not render this project. Retrying with CPU encoding; integrated GPUs are never used.")
                    self._progress(3, "Switching to CPU encoding", "Your project and source files are unchanged")
                    cmd = build_export_command(["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "0"])
                    rc, cpu_log = self.run_process(cmd, duration=total_duration, progress_start=3, progress_span=94, label="Exporting (CPU fallback)")
                    log = (log + "\nHardware encoder failed; CPU fallback log:\n" + cpu_log).strip()
                    encoder_name = "CPU fallback"
            else:
                encoder_name = "CPU (libx264)"
                reason = str(getattr(self, "_hardware_encoder_error", "") or "").strip()
                short_reason = re.sub(r"\s+", " ", reason)[-220:]
                message = "NVIDIA NVENC could not be initialized"
                if short_reason:
                    message += f": {short_reason}"
                message += ". Using CPU encoding; Intel integrated graphics are not used as an encoder."
                self._status(message)
                cmd = build_export_command(["-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-threads", "0"])
                rc, log = self.run_process(cmd, duration=total_duration, progress_start=3, progress_span=94, label="Exporting (CPU)")
            if rc != 0:
                raise RuntimeError(log[-5000:] or "FFmpeg could not render the project.")
            self._progress(98, "Verifying output", "Checking the exported MP4")
            check = self.probe(str(temp))
            if not self.stream(check, "video") or self.duration(check) <= 0:
                raise RuntimeError("The exported MP4 failed its final integrity check.")
            self._finalize(temp, output_path)
            self._status(f"Finished — your edited video is ready ({encoder_name}).")
            self._done(True, f"Export finished successfully. Encoder: {encoder_name}.", str(output_path))
        except JobCancelled as e:
            if temp: temp.unlink(missing_ok=True)
            self._done(False, str(e), "")
        except Exception as e:
            if temp: temp.unlink(missing_ok=True)
            self._done(False, f"Export failed. Your project was not changed.\n\n{e}", "")
        finally:
            if text_temp_dir:
                try:
                    import shutil
                    shutil.rmtree(text_temp_dir, ignore_errors=True)
                except Exception:
                    pass

    def open_folder(self, path):
        try:
            path = self._one_path(path, "file")
            os.startfile(str(Path(path).resolve().parent))
            return True
        except Exception:
            return False

    def cancel(self):
        if not self.busy:
            return False
        self.cancel_event.set()
        with self.process_lock:
            p = self.current_process
        if p:
            try:
                p.terminate()
                try:
                    p.wait(timeout=1.5)
                except subprocess.TimeoutExpired:
                    try:
                        p.kill()
                    except Exception:
                        pass
            except Exception:
                try:
                    p.kill()
                except Exception:
                    pass
        self._status("Stopping safely…")
        return True


def main():
    required = [FFMPEG, FFPROBE, FFPLAY]
    missing = [p.name for p in required if not p.exists()]
    if missing:
        raise SystemExit("Missing bundled FFmpeg files: " + ", ".join(missing))
    api = Api()
    api._write_log("Creating WebView window")
    window = webview.create_window(APP_TITLE, str(WEB / "index.html"), js_api=api, width=1240, height=840, min_size=(1000, 720), background_color="#06130d")
    api.window = window
    try:
        api._write_log(f"Starting pywebview {getattr(webview, '__version__', 'unknown')}")
        webview.start(debug=False)
        api._write_log("WebView event loop exited normally")
    except Exception as exc:
        api._write_log(f"WebView startup failed: {type(exc).__name__}: {exc}")
        raise


if __name__ == "__main__":
    main()
