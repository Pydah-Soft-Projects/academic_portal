"use client";

import * as React from "react";
import { useEffect } from "react";
import * as ReactDOM from "react-dom";
import * as ReactDOMClient from "react-dom/client";
import { useAuth } from "@/components/auth/AuthProvider";
import type { Authorization } from "@/components/auth/AuthProvider";

declare global {
  interface Window {
    process?: {
      env?: Record<string, string | undefined>;
    };
    React?: typeof React;
    ReactDOM?: typeof ReactDOM & {
      createRoot?: typeof ReactDOMClient.createRoot;
      hydrateRoot?: typeof ReactDOMClient.hydrateRoot;
    };
    NEMO_AI_API_URL?: string;
    PYDAH_AI_API_URL?: string;
    NEMO_AI_AUTH_TOKEN?: string;
    PYDAH_AI_AUTH_TOKEN?: string;
    NEMO_AI_ASSISTANT_ID?: string;
    PYDAH_AI_ASSISTANT_ID?: string;
    NEMO_AI_TITLE?: string;
    PYDAH_AI_TITLE?: string;
    NEMO_AI_MODE?: string;
    PYDAH_AI_MODE?: string;
    NEMO_AI_DISABLE_AUTO_MOUNT?: boolean;
    PYDAH_AI_DISABLE_AUTO_MOUNT?: boolean;
    NEMO_AI_AUTO_MOUNT?: boolean | string;
    PYDAH_AI_AUTO_MOUNT?: boolean | string;
    NEMO_AI_SERVICE_URL?: string;
    PYDAH_AI_SERVICE_URL?: string;
    NEMO_SERVICE_URL?: string;
    PORTAL_BACKEND_URL?: string;
    APPLICATION_SERVICE_URL?: string;
    NemoAIChatWidget?: React.ComponentType<{
      apiBaseUrl?: string | null;
      serviceUrl?: string | null;
      backendUrl?: string | null;
      portalUrl?: string | null;
      assistantId?: string;
      authToken?: string | null;
      title?: string | null;
      mode?: string;
    }>;
    PydahAIChatWidget?: React.ComponentType<{
      apiBaseUrl?: string | null;
      serviceUrl?: string | null;
      backendUrl?: string | null;
      portalUrl?: string | null;
      assistantId?: string;
      authToken?: string | null;
      title?: string | null;
      mode?: string;
    }>;
  }
}

// Polyfill Node.js globals & initialize Nemo window configuration immediately
if (typeof window !== "undefined") {
  const isLocal =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1";
  const portalUrl =
    process.env.NEXT_PUBLIC_PORTAL_BACKEND_URL ||
    process.env.NEXT_PUBLIC_NEMO_AI_SERVICE_URL ||
    (isLocal ? "http://localhost:4000" : (window.location.origin || "https://acad.pydah.edu.in"));
  const nemoApi =
    process.env.NEXT_PUBLIC_NEMO_AI_API_URL ||
    (isLocal ? "http://localhost:8000" : "https://nemo-ai.pydah.edu.in");

  window.process = window.process || {
    env: { NODE_ENV: "production" },
  };
  if (window.process.env) {
    window.process.env.NEXT_PUBLIC_NEMO_AI_SERVICE_URL = portalUrl;
    window.process.env.NEXT_PUBLIC_PORTAL_BACKEND_URL = portalUrl;
    window.process.env.APPLICATION_SERVICE_URL = portalUrl;
  }
  window.React = React;
  window.ReactDOM = {
    ...ReactDOM,
    createRoot: ReactDOMClient.createRoot,
    hydrateRoot: ReactDOMClient.hydrateRoot,
  };
  window.NEMO_AI_DISABLE_AUTO_MOUNT = true;
  window.PYDAH_AI_DISABLE_AUTO_MOUNT = true;
  window.NEMO_AI_AUTO_MOUNT = false;
  window.PYDAH_AI_AUTO_MOUNT = false;
  window.NEMO_AI_SERVICE_URL = portalUrl;
  window.NEMO_SERVICE_URL = portalUrl;
  window.PORTAL_BACKEND_URL = portalUrl;
  window.APPLICATION_SERVICE_URL = portalUrl;
  window.PYDAH_AI_SERVICE_URL = portalUrl;
  window.NEMO_AI_API_URL = nemoApi;
  window.PYDAH_AI_API_URL = nemoApi;
  window.NEMO_AI_ASSISTANT_ID = "portal-assistant";
  window.PYDAH_AI_ASSISTANT_ID = "portal-assistant";
}

/**
 * Resolve the Nemo AI backend endpoint.
 * In local testing / development, defaults strictly to http://localhost:8000.
 */
function resolveNemoApiUrl(): string {
  if (process.env.NEXT_PUBLIC_NEMO_AI_API_URL) {
    return process.env.NEXT_PUBLIC_NEMO_AI_API_URL;
  }
  if (typeof window !== "undefined") {
    const isLocal =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (isLocal) {
      return "http://localhost:8000";
    }
  }
  return process.env.NODE_ENV === "production"
    ? "https://nemo-ai.pydah.edu.in"
    : "http://localhost:8000";
}

/**
 * Resolve the Academic Portal host backend service URL.
 * Nemo AI engine calls this host URL to discover /ai-tools and dispatch /execute-tool.
 * In local testing / development, defaults strictly to http://localhost:4000.
 */
function resolvePortalServiceUrl(): string {
  if (process.env.NEXT_PUBLIC_PORTAL_BACKEND_URL) {
    return process.env.NEXT_PUBLIC_PORTAL_BACKEND_URL;
  }
  if (process.env.NEXT_PUBLIC_NEMO_AI_SERVICE_URL) {
    return process.env.NEXT_PUBLIC_NEMO_AI_SERVICE_URL;
  }
  if (typeof window !== "undefined") {
    const isLocal =
      window.location.hostname === "localhost" ||
      window.location.hostname === "127.0.0.1";
    if (isLocal) {
      return "http://localhost:4000";
    }
    if (window.location.origin && window.location.origin.startsWith("http")) {
      return window.location.origin;
    }
  }
  return "https://acad.pydah.edu.in";
}

const DEFAULT_NEMO_CDN_URL =
  process.env.NEXT_PUBLIC_NEMO_CDN_URL || "https://nemo-chat.pydah.edu.in";

/**
 * Checks if the user is authorized to access the Nemo AI assistant:
 * Super Admin, Principal / Vice Principal, or Head of Department (HOD).
 */
export function isUserAuthorizedForNemo(authz: Authorization | null): boolean {
  if (!authz?.roles?.length) return false;
  return authz.roles.some((r) => {
    const key = (r.roleKey || "").toLowerCase();
    const label = (r.label || "").toLowerCase();
    return (
      key === "super_admin" ||
      key === "superadmin" ||
      label.includes("super admin") ||
      key === "principal" ||
      key === "vice_principal" ||
      label.includes("principal") ||
      label.includes("director") ||
      key === "hod" ||
      label.includes("hod") ||
      label.includes("head of department") ||
      Boolean(authz.scope?.isGlobal && key.includes("admin"))
    );
  });
}

/**
 * Derives the contextual title for the Nemo widget header based on user role.
 */
export function getNemoTitleForUser(authz: Authorization | null): string {
  if (!authz?.roles?.length) return "Nemo";
  for (const r of authz.roles) {
    const key = (r.roleKey || "").toLowerCase();
    const label = (r.label || "").toLowerCase();
    if (key.includes("super_admin") || key.includes("superadmin") || label.includes("super admin")) {
      return "Nemo (Super Admin)";
    }
    if (key.includes("vice_principal") || label.includes("vice principal")) {
      return "Nemo (Vice Principal)";
    }
    if (key.includes("principal") || label.includes("principal") || label.includes("director")) {
      return "Nemo (Principal)";
    }
    if (key.includes("hod") || label.includes("hod") || label.includes("head of department")) {
      return "Nemo (HOD)";
    }
  }
  return "Nemo";
}

/**
 * Scopes raw CSS string so every rule applies strictly within scopeSelector.
 * Prevents Tailwind preflight resets (button, input, body, *) from leaking into
 * the host application and modifying existing portal UI.
 */
function scopeCss(css: string, scopeSelector: string): string {
  let out = "";
  let i = 0;

  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i]!)) i++;
    if (i >= css.length) break;

    if (css[i] === "@") {
      const atStart = i;
      while (i < css.length && css[i] !== "{" && css[i] !== ";") i++;
      const atRule = css.slice(atStart, i).trim();

      if (css[i] === ";") {
        out += atRule + ";\n";
        i++;
        continue;
      }

      if (css[i] === "{") {
        i++; // skip '{'
        if (
          atRule.startsWith("@keyframes") ||
          atRule.startsWith("@-webkit-keyframes") ||
          atRule.startsWith("@font-face")
        ) {
          const bodyStart = i;
          let depth = 1;
          while (i < css.length && depth > 0) {
            if (css[i] === "{") depth++;
            else if (css[i] === "}") depth--;
            i++;
          }
          out += `${atRule} { ${css.slice(bodyStart, i - 1)} }\n`;
        } else {
          let innerCss = "";
          let depth = 1;
          const innerStart = i;
          while (i < css.length && depth > 0) {
            if (css[i] === "{") depth++;
            else if (css[i] === "}") depth--;
            i++;
          }
          innerCss = css.slice(innerStart, i - 1);
          out += `${atRule} {\n${scopeCss(innerCss, scopeSelector)}\n}\n`;
        }
        continue;
      }
    }

    const selStart = i;
    while (i < css.length && css[i] !== "{") i++;
    const rawSelector = css.slice(selStart, i).trim();
    if (css[i] === "{") i++;

    const declStart = i;
    let depth = 1;
    while (i < css.length && depth > 0) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    const decls = css.slice(declStart, i - 1);

    const scopedSelectors = rawSelector
      .split(",")
      .map((s) => {
        const trimmed = s.trim();
        if (!trimmed) return "";
        if (trimmed === "html" || trimmed === "body" || trimmed === ":root") {
          return scopeSelector;
        }
        if (
          trimmed.startsWith("html") ||
          trimmed.startsWith("body") ||
          trimmed.startsWith(":root")
        ) {
          return `${scopeSelector} ${trimmed.replace(/^(?:html|body|:root)\s*/, "")}`.trim();
        }
        if (trimmed === "*" || trimmed === ":before" || trimmed === ":after") {
          return `${scopeSelector} ${trimmed}`;
        }
        return `${scopeSelector} ${trimmed}`;
      })
      .filter(Boolean)
      .join(", ");

    if (scopedSelectors) {
      out += `${scopedSelectors} { ${decls} }\n`;
    }
  }

  return out;
}

let activeChatRoot: ReactDOMClient.Root | null = null;

export function NemoChatWidget() {
  const { authorization, token } = useAuth();
  const isAuthorized = isUserAuthorizedForNemo(authorization);
  const widgetTitle = getNemoTitleForUser(authorization);

  useEffect(() => {
    if (!isAuthorized) {
      if (activeChatRoot) {
        try {
          activeChatRoot.unmount();
        } catch {}
        activeChatRoot = null;
      }
      document
        .querySelectorAll("#nemo-ai-chat-root, #pydah-ai-chat-root, .nemo-ai-root")
        .forEach((el) => el.remove());
      return;
    }

    let isCancelled = false;
    const styleId = "nemo-ai-scoped-style";
    const scriptId = "nemo-ai-script";
    const cdnBase = DEFAULT_NEMO_CDN_URL.replace(/\/$/, "");
    const nemoApiUrl = resolveNemoApiUrl();
    const portalServiceUrl = resolvePortalServiceUrl();

    // Ensure globals exist for UMD bundle
    if (typeof window !== "undefined") {
      window.process = window.process || {
        env: { NODE_ENV: "production" },
      };
      if (window.process.env) {
        window.process.env.NEXT_PUBLIC_NEMO_AI_SERVICE_URL = portalServiceUrl;
        window.process.env.NEXT_PUBLIC_PORTAL_BACKEND_URL = portalServiceUrl;
        window.process.env.APPLICATION_SERVICE_URL = portalServiceUrl;
      }
      window.React = React;
      window.ReactDOM = {
        ...ReactDOM,
        createRoot: ReactDOMClient.createRoot,
        hydrateRoot: ReactDOMClient.hydrateRoot,
      };
    }

    const authToken =
      token ||
      (typeof window !== "undefined"
        ? window.localStorage.getItem("ap_token") || ""
        : "");

    // 1. Configure Nemo & Pydah AI window globals for testing / production
    // Strictly disable UMD auto-mount so only this React component controls mounting
    window.NEMO_AI_DISABLE_AUTO_MOUNT = true;
    window.PYDAH_AI_DISABLE_AUTO_MOUNT = true;
    window.NEMO_AI_AUTO_MOUNT = false;
    window.PYDAH_AI_AUTO_MOUNT = false;
    window.NEMO_AI_API_URL = nemoApiUrl;
    window.PYDAH_AI_API_URL = nemoApiUrl;
    window.NEMO_AI_SERVICE_URL = portalServiceUrl;
    window.PYDAH_AI_SERVICE_URL = portalServiceUrl;
    window.NEMO_SERVICE_URL = portalServiceUrl;
    window.PORTAL_BACKEND_URL = portalServiceUrl;
    window.APPLICATION_SERVICE_URL = portalServiceUrl;
    window.NEMO_AI_AUTH_TOKEN = authToken;
    window.PYDAH_AI_AUTH_TOKEN = authToken;
    window.NEMO_AI_ASSISTANT_ID = "portal-assistant";
    window.PYDAH_AI_ASSISTANT_ID = "portal-assistant";
    window.NEMO_AI_TITLE = widgetTitle;
    window.PYDAH_AI_TITLE = widgetTitle;
    window.NEMO_AI_MODE = "widget";
    window.PYDAH_AI_MODE = "widget";

    // Helper to mount exactly one widget instance
    const tryMountWidget = () => {
      if (typeof window === "undefined" || isCancelled) return;
      if (activeChatRoot || document.getElementById("nemo-ai-chat-root")) return;

      const WidgetComp = window.NemoAIChatWidget || window.PydahAIChatWidget;
      if (WidgetComp) {
        // Clear any orphaned elements before creating
        document
          .querySelectorAll("#nemo-ai-chat-root, #pydah-ai-chat-root, .nemo-ai-root")
          .forEach((el) => el.remove());

        const container = document.createElement("div");
        container.id = "nemo-ai-chat-root";
        container.className = "nemo-ai-root print:hidden";
        document.body.appendChild(container);

        try {
          activeChatRoot = ReactDOMClient.createRoot(container);
          activeChatRoot.render(
            React.createElement(WidgetComp, {
              apiBaseUrl: nemoApiUrl,
              serviceUrl: portalServiceUrl,
              backendUrl: portalServiceUrl,
              portalUrl: portalServiceUrl,
              assistantId: "portal-assistant",
              authToken: authToken,
              title: widgetTitle,
              mode: "widget",
            }),
          );
        } catch (err) {
          console.warn("[NemoAI] Manual mount error:", err);
        }
      }
    };

    // 2. Fetch style.css and inject strictly scoped to #nemo-ai-chat-root
    if (!document.getElementById(styleId)) {
      fetch(`${cdnBase}/style.css`)
        .then((res) => res.text())
        .then((css) => {
          if (isCancelled) return;
          if (document.getElementById(styleId)) return;
          const scoped = scopeCss(css, "#nemo-ai-chat-root");
          const styleEl = document.createElement("style");
          styleEl.id = styleId;
          styleEl.textContent = scoped;
          document.head.appendChild(styleEl);
        })
        .catch(() => {
          // If fetch fails, do not inject un-scoped styles
        });
    }

    // 3. If widget bundle is already loaded in memory, mount directly
    if (window.NemoAIChatWidget || window.PydahAIChatWidget) {
      tryMountWidget();
    } else if (!document.getElementById(scriptId)) {
      // 4. Inject UMD bundle script
      const script = document.createElement("script");
      script.id = scriptId;
      script.src = `${cdnBase}/index.umd.js`;
      script.async = true;
      script.onload = () => {
        setTimeout(tryMountWidget, 50);
      };
      document.body.appendChild(script);
    }

    return () => {
      isCancelled = true;
      // Complete teardown on unmount; defer root.unmount() out of React's commit/render phase
      const rootToUnmount = activeChatRoot;
      activeChatRoot = null;
      if (rootToUnmount) {
        setTimeout(() => {
          try {
            rootToUnmount.unmount();
          } catch {}
        }, 0);
      }
      document
        .querySelectorAll("#nemo-ai-chat-root, #pydah-ai-chat-root, .nemo-ai-root")
        .forEach((el) => el.remove());

      const styleEl = document.getElementById(styleId);
      if (styleEl) {
        styleEl.remove();
      }
      const scriptEl = document.getElementById(scriptId);
      if (scriptEl) {
        scriptEl.remove();
      }
    };
  }, [isAuthorized, widgetTitle, token]);

  if (!isAuthorized) {
    return null;
  }

  return null;
}
