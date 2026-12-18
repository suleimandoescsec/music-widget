# Site Widget store listing draft

## Description

Open the page you are using in a resizable, always-on-top window. Right-click a page to float it, right-click a link to open it in its own widget, or choose a music service from the toolbar. Shortcuts include Spotify, Apple Music, YouTube Music, SoundCloud, Anghami, and YouTube. Websites stay in your current browser profile and use their normal sign-in. Site Widget requires the separate Windows companion installer.

## Permission explanations

- **activeTab** gives temporary access to the tab you choose from the toolbar or context menu.
- **scripting** temporarily sets the chosen tab's title so the Windows companion can identify its window and pin it. It also adds the volume control to widgets when the browser grants access. The title is restored after pinning.
- **contextMenus** provides the right-click actions for pages and links.
- **nativeMessaging** asks the local Windows companion to check setup or pin the window.
- **storage** remembers the last widget size and position and tracks widget windows for the session.

Optional site permissions cover the named music services only. The extension requests access to the selected service when launching its shortcut so it can add the volume slider.

The extension executes packaged code. Websites open as ordinary browser pages. Site Widget does not send browsing data or account credentials to a developer service.

## Certification notes

Run the Windows companion installer before testing. The installer for certification must authorize the extension ID assigned by the store. In the extension toolbar select a music service, or right-click an ordinary site and choose **Open page as desktop widget**. Confirm the page opens in a separate resizable window above another app. To test transfer, start playback in a normal tab before invoking the right-click action.

The listing needs a public HTTPS page for the privacy policy and Windows installer, and submission from a publisher account. The local ZIP includes a development public key for reproducible unpacked installation. The store ZIP omits that key.
