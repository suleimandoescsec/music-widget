# Site Widget for Windows

Open a website as a resizable, always-on-top browser window. The Edge or Chrome profile that opens the widget supplies its normal site login. The extension uses no cookie permissions and the Rust companion only applies the Windows pin.

## Install the local preview

1. Run **SiteWidget-Setup.exe**. The self-contained setup installs the Rust companion and extension files for your Windows user and opens Edge's extension manager.
2. In Edge, enable **Developer mode**, choose **Load unpacked**, and select the installed extension folder that Setup opens. For Chrome, do the same from its extension manager.
3. Right-click a website and choose **Open page as desktop widget**, or right-click a link and choose **Open link as desktop widget**. The extension toolbar also has shortcuts for Spotify, Apple Music, YouTube Music, SoundCloud, Anghami, and YouTube.

When Edge or Chrome allows the extension to move the current tab, that tab becomes the widget and its playback can continue. A link or music shortcut opens a new widget in the same browser profile. If the current page cannot be moved, the widget opens a fresh copy and the source tab stays open. The account and subscription used are the ones active on that site in the profile. Each service supplies its own playback and library controls. Use the widget’s Volume button for live control of compatible audio and video. When opening a music shortcut, allow access to that service to enable the slider.

## Build and distribute

Build with `cargo build --release --locked` and distribute the release binary as `SiteWidget-Setup.exe`. The executable contains the extension files and needs no admin access. The Chrome and Edge stores must approve their extensions before public store installation is available. Register published store IDs in the native host manifest through `SiteWidget-Setup.exe --install-quiet <extension-id> [<extension-id> ...]` or configure them in the installer build before distribution.

The first release gate is live testing in Edge and Chrome with each supported service: sign-in, playback after closing the source tab, restoring widget bounds, and opening a widget from the context menu. Store publication also needs publisher accounts, release assets, and a signed Windows setup.
