"use strict";
figma.showUI(__html__, { width: 440, height: 680, themeColors: true });
function resolveImportName(existingNames, baseName, createVersion) {
    const existing = new Set(existingNames);
    if (!existing.has(baseName))
        return { ok: true, name: baseName };
    if (!createVersion) {
        return {
            ok: false,
            reason: `"${baseName}" is already on the canvas. Choose "Create a new version" to import again without changing the existing frames.`,
        };
    }
    let n = 2;
    let name = `${baseName} v${n}`;
    while (existing.has(name)) {
        n += 1;
        name = `${baseName} v${n}`;
    }
    return { ok: true, name };
}
function rgb(color) {
    return {
        r: color ? color.r : 0,
        g: color ? color.g : 0,
        b: color ? color.b : 0,
    };
}
function decodeBase64(value) {
    if (typeof figma.base64Decode === "function")
        return figma.base64Decode(value);
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++)
        bytes[i] = binary.charCodeAt(i);
    return bytes;
}
function note(warnings, seen, message) {
    if (seen.has(message) || warnings.length >= 40)
        return;
    seen.add(message);
    warnings.push(message);
}
async function loadFirst(candidates, warnings, seen, layerName) {
    const list = candidates && candidates.length
        ? candidates
        : [{ family: "Inter", style: "Regular" }];
    for (let i = 0; i < list.length; i++) {
        const font = list[i];
        if (!font || !font.family || !font.style)
            continue;
        try {
            await figma.loadFontAsync({ family: String(font.family), style: String(font.style) });
            if (i > 0) {
                note(warnings, seen, `Font “${list[0].family}” is not available in Figma. Text using it was set to ${font.family} ${font.style}.`);
            }
            return { family: font.family, style: font.style };
        }
        catch (_a) {
            continue;
        }
    }
    note(warnings, seen, `${layerName}: text was skipped because no font could be loaded.`);
    return null;
}
function applyRadius(node, radius) {
    if (radius == null)
        return;
    if (Array.isArray(radius)) {
        node.topLeftRadius = radius[0] || 0;
        node.topRightRadius = radius[1] || 0;
        node.bottomRightRadius = radius[2] || 0;
        node.bottomLeftRadius = radius[3] || 0;
        return;
    }
    if (radius > 0)
        node.cornerRadius = radius;
}
async function applyFills(node, spec, warnings, seen, fallbackWhite) {
    if (spec.imageBase64) {
        try {
            const image = figma.createImage(decodeBase64(spec.imageBase64));
            node.fills = [{ type: "IMAGE", imageHash: image.hash, scaleMode: "FILL" }];
            return;
        }
        catch (_a) {
            note(warnings, seen, `${spec.name || "Image"}: image fill could not be created.`);
        }
    }
    if (spec.background && spec.background.a > 0) {
        node.fills = [
            { type: "SOLID", color: rgb(spec.background), opacity: spec.background.a },
        ];
        return;
    }
    node.fills = fallbackWhite ? [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }] : [];
}
function applyStroke(node, spec) {
    if (!spec.stroke || !(spec.stroke.weight > 0) || !spec.stroke.color)
        return;
    node.strokes = [
        { type: "SOLID", color: rgb(spec.stroke.color), opacity: spec.stroke.color.a },
    ];
    node.strokeWeight = spec.stroke.weight;
    node.strokeAlign = "INSIDE";
}
function applyShadow(node, spec) {
    if (!spec.shadow || !spec.shadow.color)
        return;
    node.effects = [
        {
            type: "DROP_SHADOW",
            color: {
                r: spec.shadow.color.r,
                g: spec.shadow.color.g,
                b: spec.shadow.color.b,
                a: spec.shadow.color.a,
            },
            offset: { x: spec.shadow.x || 0, y: spec.shadow.y || 0 },
            radius: spec.shadow.blur || 0,
            spread: spec.shadow.spread || 0,
            visible: true,
            blendMode: "NORMAL",
        },
    ];
}
function place(node, spec, parentAuto) {
    if (parentAuto)
        return;
    node.x = spec.x || 0;
    node.y = spec.y || 0;
}
const progress = { created: 0 };
async function createNode(spec, parent, warnings, seen, parentAuto, pageRoot) {
    const name = spec.name || spec.type || "Layer";
    try {
        if (spec.type === "SVG" && spec.svg) {
            const node = figma.createNodeFromSvg(spec.svg);
            node.name = name;
            parent.appendChild(node);
            place(node, spec, parentAuto);
            return;
        }
        if (spec.type === "TEXT") {
            const font = await loadFirst(spec.fontCandidates, warnings, seen, name);
            if (!font)
                return;
            const text = figma.createText();
            text.name = name;
            text.fontName = font;
            text.characters = String(spec.text || "").slice(0, 8000);
            text.fontSize = Math.max(1, spec.fontSize || 16);
            if (spec.lineHeight && spec.lineHeight > 0) {
                text.lineHeight = { unit: "PIXELS", value: spec.lineHeight };
            }
            const align = spec.textAlign;
            text.textAlignHorizontal =
                align === "center"
                    ? "CENTER"
                    : align === "right"
                        ? "RIGHT"
                        : align === "justify"
                            ? "JUSTIFIED"
                            : "LEFT";
            text.fills = [
                {
                    type: "SOLID",
                    color: rgb(spec.color),
                    opacity: spec.color ? spec.color.a : 1,
                },
            ];
            text.resize(Math.max(1, spec.width || 100), Math.max(1, spec.height || spec.fontSize || 16));
            parent.appendChild(text);
            place(text, spec, parentAuto);
            progress.created += 1;
            return;
        }
        const node = spec.type === "ELLIPSE"
            ? figma.createEllipse()
            : spec.type === "RECTANGLE" || spec.type === "IMAGE"
                ? figma.createRectangle()
                : figma.createFrame();
        node.name = name;
        const width = Math.max(1, spec.width || 1);
        const height = Math.max(1, spec.height || 1);
        if (node.resizeWithoutConstraints)
            node.resizeWithoutConstraints(width, height);
        else
            node.resize(width, height);
        await applyFills(node, spec, warnings, seen, pageRoot);
        if (spec.type !== "ELLIPSE")
            applyRadius(node, spec.radius);
        applyStroke(node, spec);
        applyShadow(node, spec);
        if (typeof spec.opacity === "number" && spec.opacity >= 0 && spec.opacity < 1) {
            node.opacity = spec.opacity;
        }
        if (spec.type === "FRAME" || pageRoot) {
            node.clipsContent = Boolean(spec.clipsContent);
            const auto = spec.layoutMode === "HORIZONTAL" || spec.layoutMode === "VERTICAL";
            node.layoutMode = auto ? spec.layoutMode : "NONE";
            if (auto) {
                node.itemSpacing = spec.itemSpacing || 0;
                node.paddingTop = spec.padding ? spec.padding.top : 0;
                node.paddingRight = spec.padding ? spec.padding.right : 0;
                node.paddingBottom = spec.padding ? spec.padding.bottom : 0;
                node.paddingLeft = spec.padding ? spec.padding.left : 0;
            }
        }
        parent.appendChild(node);
        place(node, spec, parentAuto);
        if (parentAuto) {
            try {
                node.layoutSizingHorizontal = "FIXED";
                node.layoutSizingVertical = "FIXED";
            }
            catch (_a) {
                /* Older Figma builds size children from the resized bounds. */
            }
        }
        progress.created += 1;
        if (progress.created % 25 === 0) {
            figma.ui.postMessage({
                type: "progress",
                message: `Creating layers (${progress.created})…`,
            });
        }
        const childAuto = node.layoutMode === "HORIZONTAL" || node.layoutMode === "VERTICAL";
        const children = spec.children || [];
        for (let i = 0; i < children.length; i++) {
            await createNode(children[i], node, warnings, seen, childAuto, false);
        }
    }
    catch (_b) {
        note(warnings, seen, `${name}: this layer could not be created.`);
    }
}
async function importPages(msg) {
    const pages = Array.isArray(msg.pages) ? msg.pages : [];
    if (!pages.length) {
        figma.ui.postMessage({
            type: "result",
            ok: false,
            message: "Select at least one page to import.",
        });
        return;
    }
    const baseName = String(msg.projectName || "Website design").slice(0, 80);
    const existing = figma.currentPage.children.map((child) => child.name);
    const resolved = resolveImportName(existing, baseName, Boolean(msg.createVersion));
    if (!resolved.ok) {
        figma.ui.postMessage({ type: "result", ok: false, message: resolved.reason });
        return;
    }
    const warnings = Array.isArray(msg.warnings) ? msg.warnings.slice(0, 40) : [];
    const seen = new Set();
    for (let i = 0; i < pages.length; i++) {
        const pageWarnings = pages[i].warnings;
        if (!pageWarnings)
            continue;
        for (let w = 0; w < pageWarnings.length; w++)
            note(warnings, seen, pageWarnings[w]);
    }
    let right = 0;
    for (let i = 0; i < figma.currentPage.children.length; i++) {
        const child = figma.currentPage.children[i];
        right = Math.max(right, child.x + child.width);
    }
    const project = figma.createFrame();
    project.name = resolved.name;
    project.fills = [];
    project.clipsContent = false;
    project.layoutMode = "HORIZONTAL";
    project.itemSpacing = 80;
    project.primaryAxisSizingMode = "AUTO";
    project.counterAxisSizingMode = "AUTO";
    figma.currentPage.appendChild(project);
    project.x = right > 0 ? right + 120 : 0;
    project.y = 0;
    progress.created = 0;
    for (let i = 0; i < pages.length; i++) {
        figma.ui.postMessage({
            type: "progress",
            message: `Importing ${pages[i].name || "page"} (${i + 1}/${pages.length})…`,
        });
        await createNode(pages[i], project, warnings, seen, true, true);
    }
    figma.currentPage.selection = [project];
    figma.viewport.scrollAndZoomIntoView([project]);
    const summary = `Imported ${pages.length} page${pages.length === 1 ? "" : "s"} into “${resolved.name}”.`;
    figma.notify(summary);
    figma.ui.postMessage({
        type: "result",
        ok: true,
        message: summary,
        warnings: warnings,
    });
}
figma.ui.onmessage = (msg) => {
    if (!msg || typeof msg.type !== "string")
        return;
    if (msg.type === "load-settings") {
        Promise.all([
            figma.clientStorage.getAsync("aiwp.apiBase"),
            figma.clientStorage.getAsync("aiwp.token"),
        ])
            .then((values) => {
            figma.ui.postMessage({
                type: "settings",
                apiBase: typeof values[0] === "string" ? values[0] : "",
                token: typeof values[1] === "string" ? values[1] : "",
            });
        })
            .catch(() => {
            figma.ui.postMessage({ type: "settings", apiBase: "", token: "" });
        });
        return;
    }
    if (msg.type === "save-settings") {
        void figma.clientStorage.setAsync("aiwp.apiBase", String(msg.apiBase || "").slice(0, 300));
        void figma.clientStorage.setAsync("aiwp.token", String(msg.token || "").slice(0, 4000));
        return;
    }
    if (msg.type === "import") {
        importPages(msg).catch((error) => {
            const message = error instanceof Error ? error.message : "Import failed.";
            figma.ui.postMessage({ type: "result", ok: false, message });
        });
    }
};
