/* global AIWPFigmaConvert */
const WIDTHS = { desktop: 1440, tablet: 768, mobile: 390 };

const apiBaseInput = document.getElementById("apiBase");
const tokenInput = document.getElementById("token");
const loadButton = document.getElementById("load");
const importButton = document.getElementById("import");
const chooser = document.getElementById("chooser");
const pagesEl = document.getElementById("pages");
const statusEl = document.getElementById("status");
const createVersionInput = document.getElementById("createVersion");

let loaded = null;

function post(message) {
  parent.postMessage({ pluginMessage: message }, "*");
}

function setStatus(message, kind) {
  statusEl.textContent = message || "";
  statusEl.className = "status" + (kind ? " " + kind : "");
}

function viewportWidth() {
  const selected = document.querySelector('input[name="viewport"]:checked');
  const id = selected ? selected.value : "desktop";
  return WIDTHS[id] || 1440;
}

function apiBase() {
  return apiBaseInput.value.trim().replace(/\/$/, "");
}

post({ type: "load-settings" });

window.onmessage = (event) => {
  const msg = event.data && event.data.pluginMessage;
  if (!msg) return;
  if (msg.type === "settings") {
    if (msg.apiBase && !apiBaseInput.value) apiBaseInput.value = msg.apiBase;
    if (msg.token && !tokenInput.value) tokenInput.value = msg.token;
  }
  if (msg.type === "progress") setStatus(msg.message || "");
  if (msg.type === "result") {
    importButton.disabled = false;
    loadButton.disabled = false;
    const extra = msg.warnings && msg.warnings.length ? "\n" + msg.warnings.join("\n") : "";
    setStatus((msg.message || "") + extra, msg.ok ? "ok" : "bad");
  }
};

loadButton.addEventListener("click", async () => {
  const base = apiBase();
  const token = tokenInput.value.trim();
  if (!base || !token) {
    setStatus("Enter the app URL and export token from the dashboard.", "bad");
    return;
  }
  loadButton.disabled = true;
  setStatus("Loading the export…");
  post({ type: "save-settings", apiBase: base, token: token });
  try {
    const res = await fetch(base + "/api/figma-export", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "ngrok-skip-browser-warning": "1",
      },
      body: JSON.stringify({ exportToken: token }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error((data && data.error && data.error.message) || "The export could not be loaded.");
    }
    if (!data || !Array.isArray(data.pages) || !data.pages.length) {
      throw new Error("This export has no pages.");
    }
    loaded = data;
    pagesEl.innerHTML = "";
    data.pages.forEach((page) => {
      const item = document.createElement("li");
      const label = document.createElement("label");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = true;
      box.value = page.id;
      label.appendChild(box);
      label.appendChild(document.createTextNode(" " + page.name));
      item.appendChild(label);
      pagesEl.appendChild(item);
    });
    chooser.hidden = false;
    const notes = data.warnings && data.warnings.length ? " " + data.warnings.join(" ") : "";
    setStatus("Loaded " + data.projectName + "." + notes, "ok");
  } catch (error) {
    setStatus(
      (error && error.message) ||
        "Could not reach the export API. Check the app URL and that this plugin is allowed to call it.",
      "bad",
    );
  } finally {
    loadButton.disabled = false;
  }
});

function renderSrcdoc(srcdoc, width) {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.className = "measure";
    iframe.setAttribute("sandbox", "allow-same-origin");
    iframe.setAttribute("referrerpolicy", "no-referrer");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.width = width + "px";
    iframe.style.height = "8000px";
    const timer = setTimeout(() => {
      iframe.remove();
      reject(new Error("The page took too long to render."));
    }, 20000);
    iframe.onload = () => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          clearTimeout(timer);
          const doc = iframe.contentDocument;
          if (!doc || !doc.body) {
            iframe.remove();
            reject(new Error("The page could not be rendered."));
            return;
          }
          resolve({ doc: doc, iframe: iframe });
        });
      });
    };
    iframe.srcdoc = srcdoc;
    document.body.appendChild(iframe);
  });
}

function assetMap(assets) {
  const map = {};
  (assets || []).forEach((asset) => {
    if (asset && asset.url && asset.base64) map[asset.url] = asset.base64;
  });
  return map;
}

function applyAssets(node, map, warnings) {
  if (!node) return;
  if (node.imageHref && String(node.imageHref).indexOf("data:image/") === 0) {
    const match = String(node.imageHref).match(/^data:image\/[a-z0-9.+-]+;base64,([a-z0-9+/=\s]+)$/i);
    if (match && match[1].length < 1100000) node.imageBase64 = match[1].replace(/\s/g, "");
    else warnings.push((node.name || "Image") + ": embedded image was skipped.");
    delete node.imageHref;
  } else if (node.imageHref) {
    if (map[node.imageHref]) node.imageBase64 = map[node.imageHref];
    else warnings.push((node.name || "Image") + ": image could not be loaded.");
    delete node.imageHref;
  }
  (node.children || []).forEach((child) => applyAssets(child, map, warnings));
}

importButton.addEventListener("click", async () => {
  if (!loaded) {
    setStatus("Load an export first.", "bad");
    return;
  }
  const selectedIds = Array.from(pagesEl.querySelectorAll('input[type="checkbox"]:checked')).map(
    (box) => box.value,
  );
  const selected = loaded.pages.filter((page) => selectedIds.indexOf(page.id) !== -1);
  if (!selected.length) {
    setStatus("Select at least one page.", "bad");
    return;
  }
  importButton.disabled = true;
  const warnings = [];
  const trees = [];
  try {
    for (let i = 0; i < selected.length; i++) {
      const page = selected[i];
      setStatus("Rendering " + page.name + " (" + (i + 1) + "/" + selected.length + ")…");
      const width = viewportWidth();
      const srcdoc = AIWPFigmaConvert.prepareSrcdoc(page.html, page.css, width);
      const rendered = await renderSrcdoc(srcdoc, width);
      const tree = AIWPFigmaConvert.extractDesignTree(rendered.doc, rendered.doc.body, {
        pageName: page.name,
        viewportWidth: width,
      });
      rendered.iframe.remove();
      applyAssets(tree, assetMap(page.assets), warnings);
      trees.push(tree);
    }
    setStatus("Creating Figma layers…");
    post({
      type: "import",
      projectName: loaded.projectName,
      createVersion: createVersionInput.checked,
      pages: trees,
      warnings: warnings,
    });
  } catch (error) {
    importButton.disabled = false;
    setStatus((error && error.message) || "Import failed.", "bad");
  }
});
