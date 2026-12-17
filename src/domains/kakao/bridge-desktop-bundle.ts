import JSZip from "jszip";

export const BRIDGE_APP_VERSION = "2.1.0";

export interface BridgeBundleOptions {
  serverUrl: string;
  deviceToken: string;
  academyName: string;
}

const PYTHON_BRIDGE_APP = `#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
UNIDESK KakaoTalk PC Auto-Sender Bridge (Windows)
Version: ${BRIDGE_APP_VERSION}

- Cloud Queue Pull mode: securely polls UNIDESK server with your personal Device Token
  and sends approved parent reports / notices through KakaoTalk PC.
- Local Push mode: also exposes http://127.0.0.1:5005 (/health, /send-reports).
"""

import base64
import io
import json
import os
import queue
import random
import socket
import sys
import threading
import time
from datetime import datetime
from http.server import BaseHTTPRequestHandler, HTTPServer
import tkinter as tk
from tkinter import messagebox, scrolledtext, ttk

try:
    import requests
except ImportError:
    requests = None

try:
    import pyperclip
except ImportError:
    pyperclip = None

try:
    import pyautogui
    pyautogui.FAILSAFE = True
except ImportError:
    pyautogui = None

try:
    from PIL import Image
except ImportError:
    Image = None

IS_WINDOWS = sys.platform == "win32"
if IS_WINDOWS:
    try:
        import win32clipboard
        import win32con
        import win32gui
    except ImportError:
        win32clipboard = None
        win32con = None
        win32gui = None
else:
    win32clipboard = None
    win32con = None
    win32gui = None

APP_VERSION = "${BRIDGE_APP_VERSION}"
APP_DIR = os.path.dirname(os.path.abspath(__file__))
CONFIG_PATH = os.path.join(APP_DIR, "config.json")


def load_config():
    default_cfg = {
        "server_url": "https://unidesk.vercel.app",
        "device_token": "",
        "academy_name": "유니데스크",
        "poll_interval_sec": 4,
        "dry_run": False,
        "verify_chat_title": True,
        "local_port": 5005,
    }
    if os.path.exists(CONFIG_PATH):
        try:
            with open(CONFIG_PATH, "r", encoding="utf-8") as f:
                loaded = json.load(f)
                if isinstance(loaded, dict):
                    default_cfg.update(loaded)
        except Exception:
            pass
    return default_cfg


def save_config(cfg):
    try:
        with open(CONFIG_PATH, "w", encoding="utf-8") as f:
            json.dump(cfg, f, ensure_ascii=False, indent=2)
    except Exception:
        pass


def copy_image_to_windows_clipboard(data_url: str):
    """Decodes base64 PNG/JPEG data URL and copies as CF_DIB onto Windows clipboard."""
    if not (IS_WINDOWS and win32clipboard and win32con and Image):
        raise RuntimeError("이미지 첨부를 위해 Pillow와 pywin32가 필요합니다.")
    if "," in data_url:
        _, b64 = data_url.split(",", 1)
    else:
        b64 = data_url
    raw = base64.b64decode(b64)
    img = Image.open(io.BytesIO(raw)).convert("RGB")
    buf = io.BytesIO()
    img.save(buf, "BMP")
    dib = buf.getvalue()[14:]  # strip 14-byte BMP file header -> CF_DIB
    buf.close()

    win32clipboard.OpenClipboard()
    try:
        win32clipboard.EmptyClipboard()
        win32clipboard.SetClipboardData(win32con.CF_DIB, dib)
    finally:
        win32clipboard.CloseClipboard()


def find_kakaotalk_main_hwnd():
    """Finds the KakaoTalk PC main window handle on Windows."""
    if not (IS_WINDOWS and win32gui):
        return None
    candidates = []

    def enum_cb(hwnd, _):
        if not win32gui.IsWindowVisible(hwnd):
            return
        title = win32gui.GetWindowText(hwnd) or ""
        cls = win32gui.GetClassName(hwnd) or ""
        if cls == "EVA_Window_Dblclk" and ("카카오톡" in title or "KakaoTalk" in title):
            candidates.append(hwnd)

    win32gui.EnumWindows(enum_cb, None)
    return candidates[0] if candidates else None


def get_foreground_title():
    if not (IS_WINDOWS and win32gui):
        return ""
    try:
        hwnd = win32gui.GetForegroundWindow()
        return (win32gui.GetWindowText(hwnd) or "").strip()
    except Exception:
        return ""


def send_via_kakaotalk_pc(
    recipient_name: str,
    message_text: str,
    attachment_data_url: str = "",
    dry_run: bool = False,
    verify_chat_title: bool = True,
    log_fn=None,
):
    """Automates KakaoTalk PC on Windows to deliver optional image + text message."""
    recipient = (recipient_name or "").strip()
    message = (message_text or "").strip()
    if not recipient:
        raise RuntimeError("수신자 이름(카카오톡 친구/채팅방 이름)이 비어 있습니다.")
    if not message and not attachment_data_url:
        raise RuntimeError("발송할 메시지 또는 첨부 이미지가 비어 있습니다.")

    if dry_run:
        if log_fn:
            log_fn(f"[테스트 모드] 수신자='{recipient}' | 내용='{message[:48]}...' (실제 전송 생략)")
        time.sleep(0.5)
        return

    if not IS_WINDOWS:
        raise RuntimeError("실제 카카오톡 PC 자동 발송은 Windows 환경에서만 동작합니다.")
    if not (win32gui and pyautogui and pyperclip):
        raise RuntimeError("필수 패키지(pywin32, pyautogui, pyperclip)가 설치되지 않았습니다.")

    hwnd = find_kakaotalk_main_hwnd()
    if not hwnd:
        raise RuntimeError("카카오톡 PC 창을 찾을 수 없습니다. 카카오톡 PC를 로그인 후 열어주세요.")

    # Restore & bring KakaoTalk main window to front
    try:
        win32gui.ShowWindow(hwnd, win32con.SW_RESTORE)
        win32gui.SetForegroundWindow(hwnd)
    except Exception:
        pass
    time.sleep(0.35)

    # Open friend/chatroom search with Ctrl+F
    pyautogui.hotkey("ctrl", "f")
    time.sleep(0.25)
    pyautogui.hotkey("ctrl", "a")
    pyperclip.copy(recipient)
    pyautogui.hotkey("ctrl", "v")
    time.sleep(0.75)

    # Open the top matched chatroom
    pyautogui.press("enter")
    time.sleep(0.65)

    # Safety check: confirm opened chatroom window title matches recipient
    fg_title = get_foreground_title()
    if verify_chat_title:
        norm_fg = fg_title.replace(" ", "").lower()
        norm_target = recipient.replace(" ", "").lower()
        if not fg_title or ("카카오톡" == fg_title) or (norm_target not in norm_fg and norm_fg not in norm_target):
            pyautogui.press("esc")
            raise RuntimeError(
                f"채팅방 일치 확인 실패 (요청: '{recipient}', 열린 창: '{fg_title or '없음'}'). "
                "카카오톡 친구 이름을 학생 시트의 학부모 카톡명과 정확히 맞춰주세요."
            )

    # Optional PNG report image attachment
    if attachment_data_url:
        copy_image_to_windows_clipboard(attachment_data_url)
        time.sleep(0.2)
        pyautogui.hotkey("ctrl", "v")
        time.sleep(0.6)
        pyautogui.press("enter")
        time.sleep(0.9)

    # Paste and send message text
    if message:
        pyperclip.copy(message)
        time.sleep(0.15)
        pyautogui.hotkey("ctrl", "v")
        time.sleep(0.25)
        pyautogui.press("enter")
        time.sleep(0.45)

    # Close chatroom cleanly so next search starts from main list
    pyautogui.press("esc")
    time.sleep(random.uniform(1.4, 2.2))


class LocalBridgeServer:
    """Optional http://127.0.0.1:5005 server for direct local_push mode."""

    def __init__(self, port: int, on_direct_jobs):
        self.port = port
        self.on_direct_jobs = on_direct_jobs
        self.server = None

    def start(self):
        handler_cb = self.on_direct_jobs

        class Handler(BaseHTTPRequestHandler):
            def log_message(self, format, *args):
                return

            def _send_json(self, code, payload):
                raw = json.dumps(payload, ensure_ascii=False).encode("utf-8")
                self.send_response(code)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self):
                if self.path == "/health":
                    self._send_json(200, {"ok": True, "version": APP_VERSION, "mode": "local_push"})
                else:
                    self._send_json(404, {"ok": False})

            def do_POST(self):
                if self.path == "/send-reports":
                    length = int(self.headers.get("Content-Length", "0"))
                    body = self.rfile.read(length).decode("utf-8") if length else "{}"
                    try:
                        data = json.loads(body)
                        jobs = data.get("jobs") or []
                        handler_cb(jobs)
                        self._send_json(200, {"ok": True, "queuedCount": len(jobs)})
                    except Exception as e:
                        self._send_json(400, {"ok": False, "error": str(e)})
                else:
                    self._send_json(404, {"ok": False})

        try:
            self.server = HTTPServer(("127.0.0.1", self.port), Handler)
            t = threading.Thread(target=self.server.serve_forever, daemon=True)
            t.start()
            return True
        except Exception:
            return False

    def stop(self):
        if self.server:
            try:
                self.server.shutdown()
            except Exception:
                pass


class UnideskBridgeApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.cfg = load_config()
        self.running = False
        self.stop_event = threading.Event()
        self.log_queue = queue.Queue()
        self.local_job_queue = queue.Queue()
        self.hostname = socket.gethostname()

        self.sent_count = 0
        self.failed_count = 0
        self.pending_count = 0

        self.root.title(f"UNIDESK 카카오톡 자동 발송 브리지 v{APP_VERSION}")
        self.root.geometry("680x620")
        self.root.minsize(620, 560)
        self.root.configure(bg="#FFFFFF")

        self._build_ui()
        self.local_server = LocalBridgeServer(
            int(self.cfg.get("local_port", 5005)),
            self._enqueue_local_jobs,
        )
        if self.local_server.start():
            self.log(f"로컬 브리지 포트(127.0.0.1:{self.cfg.get('local_port', 5005)}) 준비 완료")

        self.root.after(200, self._drain_logs)
        self.root.protocol("WM_DELETE_WINDOW", self._on_close)

        # Auto-connect if device_token is already pre-configured from UNIDESK download
        if self.cfg.get("device_token", "").strip():
            self.root.after(500, self.toggle_running)

    def _build_ui(self):
        style = ttk.Style()
        try:
            style.theme_use("clam")
        except Exception:
            pass

        # Header
        header = tk.Frame(self.root, bg="#000000", padx=20, pady=14)
        header.pack(fill="x")

        title_row = tk.Frame(header, bg="#000000")
        title_row.pack(fill="x")
        tk.Label(
            title_row,
            text="UNIDESK · KAKAO AUTO-SENDER",
            fg="#FFFFFF",
            bg="#000000",
            font=("Consolas", 11, "bold"),
        ).pack(side="left")

        self.status_badge = tk.Label(
            title_row,
            text="● 대기 중",
            fg="#A9A9A9",
            bg="#000000",
            font=("Malgun Gothic", 9, "bold"),
        )
        self.status_badge.pack(side="right")

        tk.Label(
            header,
            text="승인된 학부모 리포트 · 안내문을 카카오톡 PC로 자동 전송합니다.",
            fg="#CCCCCC",
            bg="#000000",
            font=("Malgun Gothic", 9),
        ).pack(anchor="w", pady=(4, 0))

        # Body container
        body = tk.Frame(self.root, bg="#FFFFFF", padx=20, pady=16)
        body.pack(fill="both", expand=True)

        # Config grid
        cfg_frame = tk.Frame(body, bg="#FAFAFA", highlightbackground="#E8E8E8", highlightthickness=1, padx=14, pady=12)
        cfg_frame.pack(fill="x")

        tk.Label(cfg_frame, text="UNIDESK 서버 주소", bg="#FAFAFA", fg="#555555", font=("Malgun Gothic", 9, "bold")).grid(row=0, column=0, sticky="w", pady=4)
        self.url_var = tk.StringVar(value=self.cfg.get("server_url", ""))
        tk.Entry(cfg_frame, textvariable=self.url_var, width=54, relief="flat", bg="#FFFFFF", highlightbackground="#D1D1D1", highlightthickness=1).grid(row=0, column=1, sticky="ew", padx=(10, 0), pady=4)

        tk.Label(cfg_frame, text="디바이스 페어링 토큰", bg="#FAFAFA", fg="#555555", font=("Malgun Gothic", 9, "bold")).grid(row=1, column=0, sticky="w", pady=4)
        self.token_var = tk.StringVar(value=self.cfg.get("device_token", ""))
        tk.Entry(cfg_frame, textvariable=self.token_var, width=54, relief="flat", bg="#FFFFFF", highlightbackground="#D1D1D1", highlightthickness=1, font=("Consolas", 9)).grid(row=1, column=1, sticky="ew", padx=(10, 0), pady=4)

        opt_row = tk.Frame(cfg_frame, bg="#FAFAFA")
        opt_row.grid(row=2, column=0, columnspan=2, sticky="ew", pady=(8, 0))

        self.dry_run_var = tk.BooleanVar(value=bool(self.cfg.get("dry_run", False)))
        tk.Checkbutton(
            opt_row,
            text="테스트 모드 (실제 카톡 전송 안 함)",
            variable=self.dry_run_var,
            bg="#FAFAFA",
            activebackground="#FAFAFA",
            font=("Malgun Gothic", 9),
        ).pack(side="left")

        self.verify_title_var = tk.BooleanVar(value=bool(self.cfg.get("verify_chat_title", True)))
        tk.Checkbutton(
            opt_row,
            text="채팅방 이름 일치 안전 확인 (권장)",
            variable=self.verify_title_var,
            bg="#FAFAFA",
            activebackground="#FAFAFA",
            font=("Malgun Gothic", 9),
        ).pack(side="left", padx=(16, 0))

        cfg_frame.columnconfigure(1, weight=1)

        # KPI Counters
        kpi_frame = tk.Frame(body, bg="#FFFFFF", pady=14)
        kpi_frame.pack(fill="x")

        self.lbl_pending = self._make_kpi(kpi_frame, "대기 큐", "0", 0)
        self.lbl_sent = self._make_kpi(kpi_frame, "발송 완료", "0", 1)
        self.lbl_failed = self._make_kpi(kpi_frame, "실패", "0", 2)

        # Action Controls
        btn_row = tk.Frame(body, bg="#FFFFFF")
        btn_row.pack(fill="x", pady=(0, 12))

        self.start_btn = tk.Button(
            btn_row,
            text="▶ 자동 발송 연결 시작",
            command=self.toggle_running,
            bg="#000000",
            fg="#FFFFFF",
            activebackground="#222222",
            activeforeground="#FFFFFF",
            relief="flat",
            padx=18,
            pady=9,
            font=("Malgun Gothic", 10, "bold"),
            cursor="hand2",
        )
        self.start_btn.pack(side="left")

        tk.Button(
            btn_row,
            text="연결 테스트 (PING)",
            command=self.manual_ping,
            bg="#FFFFFF",
            fg="#000000",
            relief="solid",
            bd=1,
            padx=14,
            pady=8,
            font=("Malgun Gothic", 9),
            cursor="hand2",
        ).pack(side="left", padx=(10, 0))

        tk.Button(
            btn_row,
            text="로그 비우기",
            command=self._clear_logs,
            bg="#FFFFFF",
            fg="#757575",
            relief="solid",
            bd=1,
            padx=12,
            pady=8,
            font=("Malgun Gothic", 9),
            cursor="hand2",
        ).pack(side="right")

        # Log area
        tk.Label(body, text="REAL-TIME LOG", bg="#FFFFFF", fg="#757575", font=("Consolas", 9, "bold")).pack(anchor="w")
        self.log_box = scrolledtext.ScrolledText(
            body,
            height=15,
            font=("Consolas", 9),
            bg="#FAFAFA",
            fg="#111111",
            relief="flat",
            highlightbackground="#E8E8E8",
            highlightthickness=1,
            state="disabled",
        )
        self.log_box.pack(fill="both", expand=True, pady=(4, 0))

    def _make_kpi(self, parent, title, initial, col):
        box = tk.Frame(parent, bg="#FAFAFA", highlightbackground="#E8E8E8", highlightthickness=1, padx=14, pady=10)
        box.grid(row=0, column=col, sticky="ew", padx=(0 if col == 0 else 8, 0))
        parent.columnconfigure(col, weight=1)
        tk.Label(box, text=title, bg="#FAFAFA", fg="#757575", font=("Malgun Gothic", 8)).pack(anchor="w")
        val = tk.Label(box, text=initial, bg="#FAFAFA", fg="#000000", font=("Consolas", 18, "bold"))
        val.pack(anchor="w", pady=(2, 0))
        return val

    def _update_kpis(self):
        self.lbl_pending.config(text=str(self.pending_count))
        self.lbl_sent.config(text=str(self.sent_count))
        self.lbl_failed.config(text=str(self.failed_count))

    def log(self, msg: str):
        ts = datetime.now().strftime("%H:%M:%S")
        self.log_queue.put(f"[{ts}] {msg}")

    def _drain_logs(self):
        try:
            while True:
                line = self.log_queue.get_nowait()
                self.log_box.config(state="normal")
                self.log_box.insert("end", line + "\\n")
                self.log_box.see("end")
                self.log_box.config(state="disabled")
        except queue.Empty:
            pass
        self._update_kpis()
        self.root.after(250, self._drain_logs)

    def _clear_logs(self):
        self.log_box.config(state="normal")
        self.log_box.delete("1.0", "end")
        self.log_box.config(state="disabled")

    def _enqueue_local_jobs(self, jobs):
        for j in jobs:
            self.local_job_queue.put(j)
        self.log(f"[로컬 수신] 직접 발송 요청 {len(jobs)}건을 대기열에 추가했습니다.")

    def _api_call(self, payload: dict):
        if requests is None:
            raise RuntimeError("requests 패키지가 설치되어 있지 않습니다.")
        base = self.url_var.get().strip().rstrip("/")
        token = self.token_var.get().strip()
        if not base or not token:
            raise RuntimeError("서버 주소와 디바이스 페어링 토큰을 입력해 주세요.")
        res = requests.post(
            f"{base}/api/kakao/bridge/agent",
            headers={
                "Content-Type": "application/json",
                "X-Unidesk-Device-Token": token,
            },
            json=payload,
            timeout=15,
        )
        data = res.json() if res.content else {}
        if not res.ok:
            raise RuntimeError(data.get("error") or f"HTTP {res.status_code}")
        return data

    def manual_ping(self):
        self._persist_ui_config()
        def run():
            try:
                data = self._api_call({
                    "action": "heartbeat",
                    "hostname": self.hostname,
                    "version": APP_VERSION,
                })
                self.pending_count = int(data.get("pending_count", 0))
                self.log(
                    f"연결 성공! 학원: {data.get('academy_name', 'UNIDESK')} | "
                    f"대기 큐: {self.pending_count}건 | 오늘 발송: {data.get('sent_today_count', 0)}건"
                )
            except Exception as e:
                self.log(f"연결 실패: {e}")
        threading.Thread(target=run, daemon=True).start()

    def _persist_ui_config(self):
        self.cfg["server_url"] = self.url_var.get().strip().rstrip("/")
        self.cfg["device_token"] = self.token_var.get().strip()
        self.cfg["dry_run"] = bool(self.dry_run_var.get())
        self.cfg["verify_chat_title"] = bool(self.verify_title_var.get())
        save_config(self.cfg)

    def toggle_running(self):
        if self.running:
            self.running = False
            self.stop_event.set()
            self.start_btn.config(text="▶ 자동 발송 연결 시작", bg="#000000")
            self.status_badge.config(text="● 일시 정지", fg="#A9A9A9")
            self.log("자동 발송 폴링을 중지했습니다.")
            return

        if not self.token_var.get().strip():
            messagebox.showwarning("토큰 필요", "UNIDESK 설정 화면의 디바이스 페어링 토큰을 입력해 주세요.")
            return

        self._persist_ui_config()
        self.running = True
        self.stop_event.clear()
        self.start_btn.config(text="■ 자동 발송 중지", bg="#B91C1C")
        self.status_badge.config(text="● 실시간 연결 중", fg="#4ADE80")
        self.log("UNIDESK 클라우드 큐와 실시간 연결을 시작합니다…")
        threading.Thread(target=self._poll_loop, daemon=True).start()

    def _poll_loop(self):
        interval = max(2, int(self.cfg.get("poll_interval_sec", 4)))
        last_hb = 0.0

        while self.running and not self.stop_event.is_set():
            now = time.time()
            # 1. Send heartbeat every 12 seconds
            if now - last_hb >= 12:
                try:
                    hb = self._api_call({
                        "action": "heartbeat",
                        "hostname": self.hostname,
                        "version": APP_VERSION,
                    })
                    self.pending_count = int(hb.get("pending_count", 0))
                    last_hb = now
                except Exception as e:
                    self.log(f"하트비트 오류: {e}")
                    time.sleep(interval)
                    continue

            # 2. Drain any direct local_push jobs first
            while not self.local_job_queue.empty():
                job = self.local_job_queue.get()
                try:
                    send_via_kakaotalk_pc(
                        recipient_name=job.get("recipientName") or job.get("recipient_name", ""),
                        message_text=job.get("messageText") or job.get("message_text", ""),
                        attachment_data_url=job.get("attachmentPreviewUrl") or job.get("attachment_data_url", ""),
                        dry_run=bool(self.dry_run_var.get()),
                        verify_chat_title=bool(self.verify_title_var.get()),
                        log_fn=self.log,
                    )
                    self.sent_count += 1
                    self.log(f"[로컬 발송 완료] {job.get('recipientName') or job.get('recipient_name')}")
                except Exception as e:
                    self.failed_count += 1
                    self.log(f"[로컬 발송 실패] {e}")

            # 3. Claim approved cloud jobs from UNIDESK
            try:
                claimed = self._api_call({"action": "claim", "limit": 5})
                jobs = claimed.get("jobs") or []
                for job in jobs:
                    if not self.running or self.stop_event.is_set():
                        break
                    job_id = job.get("id")
                    recipient = job.get("recipient_name", "")
                    student = job.get("student_name", "")
                    msg = job.get("message_text", "")
                    img = job.get("attachment_data_url") or ""
                    self.log(f"발송 시작 → {recipient} ({student})")
                    try:
                        send_via_kakaotalk_pc(
                            recipient_name=recipient,
                            message_text=msg,
                            attachment_data_url=img,
                            dry_run=bool(self.dry_run_var.get()),
                            verify_chat_title=bool(self.verify_title_var.get()),
                            log_fn=self.log,
                        )
                        self._api_call({"action": "complete", "job_id": job_id, "success": True})
                        self.sent_count += 1
                        self.pending_count = max(0, self.pending_count - 1)
                        self.log(f"✓ 발송 완료 → {recipient}")
                    except Exception as send_err:
                        self._api_call({
                            "action": "complete",
                            "job_id": job_id,
                            "success": False,
                            "error": str(send_err),
                        })
                        self.failed_count += 1
                        self.pending_count = max(0, self.pending_count - 1)
                        self.log(f"✕ 발송 실패 ({recipient}): {send_err}")
            except Exception as e:
                self.log(f"큐 조회 오류: {e}")

            self.stop_event.wait(interval)

    def _on_close(self):
        self.running = False
        self.stop_event.set()
        self.local_server.stop()
        self.root.destroy()


if __name__ == "__main__":
    root = tk.Tk()
    app = UnideskBridgeApp(root)
    root.mainloop()
`;

const RUN_BAT = `@echo off
chcp 65001 > nul
title UNIDESK 카카오톡 자동 발송 브리지
cd /d "%~dp0"

echo ========================================================
echo   UNIDESK KakaoTalk Auto-Sender Bridge (v${BRIDGE_APP_VERSION})
echo ========================================================
echo.

where python >nul 2>nul
if errorlevel 1 (
  echo [오류] Python 3.10 이상이 설치되어 있지 않습니다.
  echo Microsoft Store 또는 https://www.python.org/downloads/ 에서 Python 설치 시
  echo "Add python.exe to PATH" 를 체크한 뒤 다시 실행해 주세요.
  echo.
  pause
  exit /b 1
)

if not exist ".venv\\Scripts\\python.exe" (
  echo [1/2] 첫 실행 환경을 준비하는 중입니다... (약 20~40초 소요)
  python -m venv .venv
  ".venv\\Scripts\\python.exe" -m pip install --upgrade pip --quiet
  ".venv\\Scripts\\python.exe" -m pip install requests pyperclip pyautogui Pillow pywin32 --quiet
  echo 환경 준비 완료!
)

echo [2/2] UNIDESK 카카오톡 자동 발송 앱을 실행합니다...
start "" ".venv\\Scripts\\pythonw.exe" "unidesk_kakao_bridge.py"
exit /b 0
`;

const BUILD_EXE_BAT = `@echo off
chcp 65001 > nul
cd /d "%~dp0"
if not exist ".venv\\Scripts\\python.exe" (
  call "UNIDESK_카톡발송기_실행.bat"
)
".venv\\Scripts\\python.exe" -m pip install pyinstaller --quiet
".venv\\Scripts\\pyinstaller.exe" --onefile --windowed --name "UNIDESK_KakaoBridge" unidesk_kakao_bridge.py
echo.
echo dist\\UNIDESK_KakaoBridge.exe 생성 완료! (config.json 을 같은 폴더에 두세요)
pause
`;

const README_TXT = `UNIDESK 카카오톡 PC 자동 발송 브리지 (Windows) v${BRIDGE_APP_VERSION}
====================================================================

[포함 파일]
1. UNIDESK_카톡발송기_실행.bat   - 더블클릭 실행 파일 (최초 1회 자동 설치)
2. unidesk_kakao_bridge.py      - 자동 발송 데스크톱 앱 본체
3. config.json                  - 회원님의 UNIDESK 서버 주소 & 개인 페어링 토큰 (자동 입력됨)
4. build_exe.bat                - 원할 경우 단독 .exe 로 패키징하는 스크립트

[3단계 시작 가이드]
1. 이 ZIP 파일의 압축을 바탕화면 등 원하는 폴더에 완전히 풀어주세요.
   (압축 파일 안에서 바로 실행하면 설정이 저장되지 않습니다.)
2. Windows PC에서 '카카오톡 PC'를 로그인한 상태로 열어두세요.
3. 'UNIDESK_카톡발송기_실행.bat' 를 더블클릭하세요.
   - 앱이 켜지면 config.json 의 개인 토큰으로 UNIDESK와 자동으로 연결됩니다.
   - UNIDESK 웹의 [설정 > 06 KAKAO BRIDGE] 에서 '● ONLINE' 표시를 확인하세요!

[안전 발송 팁]
- 처음 테스트할 때는 앱 상단의 '테스트 모드 (실제 카톡 전송 안 함)'를 체크한 상태에서
  UNIDESK [만능 템플릿 > 03 카톡 큐]에서 발송 승인을 눌러 흐름을 확인해 보세요.
- '채팅방 이름 일치 안전 확인'이 켜져 있으면, 학생 시트의 학부모 카톡명과
  열린 채팅방 제목이 일치할 때만 메시지를 전송해 오발송을 방지합니다.
- 발송 도중 급히 멈추고 싶으면 마우스 커서를 화면 왼쪽 위 모서리로 이동하거나
  앱의 '자동 발송 중지' 버튼을 누르세요.
`;

export async function buildDesktopBridgeZip(opts: BridgeBundleOptions): Promise<Uint8Array> {
  const zip = new JSZip();
  const folder = zip.folder("unidesk-kakao-bridge") ?? zip;

  const configJson = JSON.stringify(
    {
      server_url: opts.serverUrl.replace(/\/$/, ""),
      device_token: opts.deviceToken,
      academy_name: opts.academyName || "유니데스크",
      poll_interval_sec: 4,
      dry_run: false,
      verify_chat_title: true,
      local_port: 5005,
    },
    null,
    2
  );

  folder.file("config.json", configJson);
  folder.file("unidesk_kakao_bridge.py", PYTHON_BRIDGE_APP);
  folder.file("UNIDESK_카톡발송기_실행.bat", RUN_BAT);
  folder.file("build_exe.bat", BUILD_EXE_BAT);
  folder.file("README.txt", README_TXT);

  return zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
}
