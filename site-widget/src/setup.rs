use serde_json::json;
use std::{
    env, fs, io,
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::Command,
};

const HOST: &str = "me.suleimanalnsour.site_widget";
const EXTENSION_ID: &str = "gekfalogplnnfgljnkdcpkgnmhonflnl";
const CREATE_NO_WINDOW: u32 = 0x08000000;
const FILES: &[(&str, &[u8])] = &[
    ("icons/16.png", include_bytes!("../extension/icons/16.png")),
    ("icons/32.png", include_bytes!("../extension/icons/32.png")),
    ("icons/48.png", include_bytes!("../extension/icons/48.png")),
    (
        "icons/128.png",
        include_bytes!("../extension/icons/128.png"),
    ),
    (
        "manifest.json",
        include_bytes!("../extension/manifest.json"),
    ),
    (
        "audio-control.js",
        include_bytes!("../extension/audio-control.js"),
    ),
    ("worker.js", include_bytes!("../extension/worker.js")),
    ("pin.html", include_bytes!("../extension/pin.html")),
    ("pin.js", include_bytes!("../extension/pin.js")),
    ("popup.html", include_bytes!("../extension/popup.html")),
    ("popup.css", include_bytes!("../extension/popup.css")),
    ("popup.js", include_bytes!("../extension/popup.js")),
];

fn register_host(browser_key: &str, manifest: &Path) -> io::Result<()> {
    let system_root = env::var_os("SystemRoot").ok_or(io::ErrorKind::NotFound)?;
    let output = Command::new(PathBuf::from(system_root).join("System32/reg.exe"))
        .args([
            "add",
            &format!(r"HKCU\Software\{browser_key}\NativeMessagingHosts\{HOST}"),
            "/ve",
            "/t",
            "REG_SZ",
            "/d",
        ])
        .arg(manifest)
        .arg("/f")
        .creation_flags(CREATE_NO_WINDOW)
        .output()?;
    if output.status.success() {
        Ok(())
    } else {
        Err(io::Error::other(format!(
            "Failed to register {browser_key}: {}",
            String::from_utf8_lossy(&output.stderr).trim()
        )))
    }
}

fn install(store_ids: &[String]) -> io::Result<PathBuf> {
    let root = PathBuf::from(env::var_os("LOCALAPPDATA").ok_or(io::ErrorKind::NotFound)?)
        .join("SiteWidget");
    let extension = root.join("extension");
    fs::create_dir_all(&extension)?;
    for (name, data) in FILES {
        let file = extension.join(name);
        if let Some(parent) = file.parent() {
            fs::create_dir_all(parent)?;
        }
        fs::write(file, data)?;
    }
    let exe = root.join("site-widget.exe");
    let current = env::current_exe()?;
    if current != exe {
        fs::copy(current, &exe)?;
    }
    let mut allowed_origins = vec![format!("chrome-extension://{EXTENSION_ID}/")];
    for id in store_ids {
        if id.len() != 32 || !id.bytes().all(|b| (b'a'..=b'p').contains(&b)) {
            return Err(io::Error::new(
                io::ErrorKind::InvalidInput,
                "Invalid store extension ID",
            ));
        }
        let origin = format!("chrome-extension://{id}/");
        if !allowed_origins.contains(&origin) {
            allowed_origins.push(origin);
        }
    }
    let manifest = root.join("native-host.json");
    fs::write(
        &manifest,
        serde_json::to_vec_pretty(&json!({
            "name": HOST, "description": "Pins Site Widget browser windows on Windows",
            "path": exe, "type": "stdio", "allowed_origins": allowed_origins
        }))?,
    )?;
    for key in [r"Microsoft\Edge", r"Google\Chrome"] {
        register_host(key, &manifest)?;
    }
    Ok(extension)
}

#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(parent: isize, text: *const u16, title: *const u16, style: u32) -> i32;
}

fn notice(message: &str, style: u32) {
    let text: Vec<_> = message.encode_utf16().chain([0]).collect();
    let title: Vec<_> = "Site Widget Setup".encode_utf16().chain([0]).collect();
    unsafe { MessageBoxW(0, text.as_ptr(), title.as_ptr(), style) };
}

pub fn run(quiet: bool, store_ids: &[String]) -> io::Result<()> {
    let extension = match install(store_ids) {
        Ok(extension) => extension,
        Err(error) => {
            if !quiet {
                notice(&error.to_string(), 0x10);
            }
            return Err(error);
        }
    };
    if quiet {
        return Ok(());
    }
    if let Some(program_files) = env::var_os("ProgramFiles(x86)") {
        let edge = PathBuf::from(program_files).join("Microsoft/Edge/Application/msedge.exe");
        if edge.is_file() {
            let _ = Command::new(edge).arg("edge://extensions/").spawn();
        }
    }
    let _ = Command::new("explorer.exe").arg(&extension).spawn();
    notice(
        &format!("The Windows companion is installed.\n\nIn Edge Extensions, choose Developer mode, then Load unpacked and select this folder:\n\n{}",
            extension.display()),
        0x40,
    );
    Ok(())
}
