function setupDeviceGuide() {
  const devices = document.querySelectorAll('.install-picker input[name="device"]');
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const preferred = ios ? "ios" : /Android/.test(navigator.userAgent) ? "android" : "desktop";

  function showGuide() {
    for (const device of devices) {
      document.getElementById(device.getAttribute("aria-controls")).hidden = !device.checked;
    }
  }

  for (const device of devices) {
    device.checked = device.value === preferred;
    device.addEventListener("change", showGuide);
  }
  showGuide();
}

export function setupInstall(t) {
  setupDeviceGuide();
  const button = document.querySelector("#native-install");
  let offer;
  let installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let status = "waiting";

  function render() {
    button.hidden = installed || !offer;
    const offline = document.querySelector("#offline");
    offline.textContent = t(status);
    offline.toggleAttribute("data-ready", status === "ready");
    document.querySelector("#installed").hidden = !installed;
  }

  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    offer = event;
    render();
  });
  button.onclick = async () => {
    const current = offer;
    offer = null;
    render();
    try {
      await current.prompt();
    } catch {
      // The platform instructions remain visible if the browser withdraws its offer.
    }
  };
  window.addEventListener("appinstalled", () => {
    installed = true;
    offer = null;
    render();
  });

  async function register() {
    try {
      const registration = await navigator.serviceWorker.register("/sw.js");
      if (!registration.active && registration.installing) {
        registration.installing.addEventListener("statechange", event => {
          if (event.target.state === "redundant") {
            status = "onlineOnly";
            render();
          }
        });
      }
      await navigator.serviceWorker.ready;
      status = "ready";
    } catch {
      status = "onlineOnly";
    }
    render();
  }
  register();
  return render;
}
