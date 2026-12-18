#![windows_subsystem = "windows"]
mod setup;

use serde::Deserialize;
use serde_json::{json, Value};
use std::{
    ffi::c_void,
    io::{self, Read, Write},
    thread,
    time::{Duration, Instant},
};

type Hwnd = *mut c_void;
#[link(name = "user32")]
extern "system" {
    fn EnumWindows(callback: extern "system" fn(Hwnd, isize) -> i32, data: isize) -> i32;
    fn GetWindowTextW(window: Hwnd, text: *mut u16, size: i32) -> i32;
    fn GetClassNameW(window: Hwnd, text: *mut u16, size: i32) -> i32;
    fn SetWindowPos(window: Hwnd, after: Hwnd, x: i32, y: i32, w: i32, h: i32, flags: u32) -> i32;
}

#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case")]
enum Request {
    Ping,
    Pin { token: String },
}

struct Search<'a> {
    title: &'a str,
    window: Hwnd,
}

extern "system" fn find_window(window: Hwnd, data: isize) -> i32 {
    let search = unsafe { &mut *(data as *mut Search<'_>) };
    let mut class = [0; 80];
    let size = unsafe { GetClassNameW(window, class.as_mut_ptr(), class.len() as i32) };
    if String::from_utf16_lossy(&class[..size.max(0) as usize]) != "Chrome_WidgetWin_1" {
        return 1;
    }
    let mut text = [0; 256];
    let size = unsafe { GetWindowTextW(window, text.as_mut_ptr(), text.len() as i32) };
    if String::from_utf16_lossy(&text[..size.max(0) as usize]).starts_with(search.title) {
        search.window = window;
        return 0;
    }
    1
}

fn pin(token: &str) -> bool {
    if token.len() != 32 || !token.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return false;
    }
    let title = format!("Site Widget {token}");
    let deadline = Instant::now() + Duration::from_secs(3);
    while Instant::now() < deadline {
        let mut search = Search {
            title: &title,
            window: std::ptr::null_mut(),
        };
        unsafe { EnumWindows(find_window, &mut search as *mut Search<'_> as isize) };
        if !search.window.is_null() {
            const HWND_TOPMOST: Hwnd = -1isize as Hwnd;
            const KEEP_BOUNDS_AND_FOCUS: u32 = 0x0013;
            return unsafe {
                SetWindowPos(
                    search.window,
                    HWND_TOPMOST,
                    0,
                    0,
                    0,
                    0,
                    KEEP_BOUNDS_AND_FOCUS,
                )
            } != 0;
        }
        thread::sleep(Duration::from_millis(45));
    }
    false
}

fn respond(request: Request) -> Value {
    match request {
        Request::Ping => json!({"ok":true,"version":env!("CARGO_PKG_VERSION")}),
        Request::Pin { token } => json!({"ok":pin(&token)}),
    }
}

fn native_message() -> io::Result<()> {
    let mut input = io::stdin().lock();
    let mut size = [0; 4];
    input.read_exact(&mut size)?;
    let size = u32::from_le_bytes(size) as usize;
    if size > 4096 {
        return Err(io::ErrorKind::InvalidData.into());
    }
    let mut data = vec![0; size];
    input.read_exact(&mut data)?;
    let reply = serde_json::from_slice(&data)
        .map(respond)
        .unwrap_or_else(|_| json!({"ok":false}));
    let bytes = serde_json::to_vec(&reply)?;
    let mut output = io::stdout().lock();
    output.write_all(&(bytes.len() as u32).to_le_bytes())?;
    output.write_all(&bytes)?;
    output.flush()
}

fn main() -> io::Result<()> {
    let args: Vec<String> = std::env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        None => setup::run(false, &[]),
        Some("--install-quiet") => setup::run(true, &args[1..]),
        Some(origin) if origin.starts_with("chrome-extension://") => native_message(),
        Some(_) => Err(io::ErrorKind::InvalidInput.into()),
    }
}
