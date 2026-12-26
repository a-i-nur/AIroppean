export function setupInstall(t) {
  const button = document.querySelector("#native-install");
  let offer;
  let installed = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let status = "waiting";

  function render() {
    button.hidden = installed || !offer;
    document.querySelector("#offline").textContent = t(status);
    for (const item of document.querySelectorAll('[data-i18n="install"]')) {
      item.textContent = t(installed ? "installed" : "install");
    }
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
