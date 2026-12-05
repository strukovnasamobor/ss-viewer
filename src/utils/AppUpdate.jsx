// The service worker registration, kept so the app can look for a new version later,
// e.g. when it comes back from the background. With registerType "autoUpdate" a new
// version found this way is activated and the page reloads by itself
let swRegistration = null;

export function setSWRegistration(registration) {
  swRegistration = registration;
}

export function checkForAppUpdate() {
  swRegistration?.update().catch((error) => {
    console.log("AppUpdate > Could not check for a new version:", error);
  });
}
