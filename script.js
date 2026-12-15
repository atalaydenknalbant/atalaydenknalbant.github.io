const header = document.querySelector(".site-header");
const navToggle = document.querySelector(".nav-toggle");
const navLinks = document.querySelector(".nav-links");
const subscribers = new Set();
const animationStart = performance.now();
let elapsed = 0;
let scrollFrame = null;

document.querySelector("#year").textContent = new Date().getFullYear();
const cvLink = document.querySelector("#cv-link");
if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)) {
  fetch(cvLink.href, { method: "HEAD" })
    .then((response) => {
      cvLink.hidden = !response.ok || !response.headers.get("content-type")?.startsWith("application/pdf");
    })
    .catch(() => { /* The private CV is optional outside the local preview. */ });
}
const updateHeader = () => {
  header.dataset.elevated = String(scrollY > 18);
};
addEventListener("scroll", updateHeader, { passive: true });
updateHeader();

function animate(now) {
  elapsed = (now - animationStart) / 1000;
  subscribers.forEach((draw) => draw(elapsed));
  requestAnimationFrame(animate);
}
function subscribe(draw) {
  subscribers.add(draw);
  draw(elapsed);
}
requestAnimationFrame(animate);

function setMenu(open, restoreFocus = false) {
  navLinks.querySelector(".nav-wave")?.classList.remove("nav-wave");
  navToggle.setAttribute("aria-expanded", String(open));
  navToggle.setAttribute(
    "aria-label",
    open ? "Close navigation" : "Open navigation",
  );
  navToggle.title = open ? "Close navigation" : "Open navigation";
  navToggle.querySelector("img").src =
    "assets/icons/" + (open ? "x" : "menu") + ".svg";
  navLinks.classList.toggle("open", open);
  document.body.classList.toggle("menu-open", open);
  if (restoreFocus) navToggle.focus();
}
navToggle.addEventListener("click", () =>
  setMenu(navToggle.getAttribute("aria-expanded") !== "true"),
);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && navLinks.classList.contains("open"))
    setMenu(false, true);
});
function closeMenuOutsideHeader(event) {
  if (!header.contains(event.target) && navLinks.classList.contains("open"))
    setMenu(false);
}
document.addEventListener("click", closeMenuOutsideHeader);
document.addEventListener("focusin", closeMenuOutsideHeader);
matchMedia("(min-width: 761px)").addEventListener("change", (event) => {
  if (event.matches) setMenu(false);
});

const citation = document.querySelector("#citation");
const reference = document.querySelector("#reference");
const copyStatus = document.querySelector("#copy-status");

document.querySelectorAll("[data-cite]").forEach((button) => {
  button.addEventListener("click", () => {
    const paper = document.getElementById(button.dataset.cite);
    const title = paper.querySelector("h3 a");
    const authors = paper.querySelector(".authors").textContent;
    const venue = paper.querySelector(".venue").textContent;
    const year = paper.querySelector("time")?.dateTime;
    const authorYear = [authors, year && `(${year})`].filter(Boolean).join(" ");
    reference.textContent = [authorYear, title.textContent, venue, title.href]
      .filter(Boolean).join(". ");
    copyStatus.textContent = "";
    citation.showModal();
  });
});

document.querySelector("#copy-reference").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText(reference.textContent);
    copyStatus.textContent = "Copied";
  } catch {
    window.getSelection().selectAllChildren(reference);
    copyStatus.textContent = "Selected for manual copying";
  }
});

document.querySelectorAll(".paper-links [aria-controls]").forEach((button) => {
  button.addEventListener("click", () => {
    const figure = document.getElementById(button.getAttribute("aria-controls"));
    figure.hidden = !figure.hidden;
    button.setAttribute("aria-expanded", String(!figure.hidden));
  });
});

const stopScroll = () => {
  cancelAnimationFrame(scrollFrame);
  scrollFrame = null;
};
addEventListener("wheel", stopScroll, { passive: true });
addEventListener("touchmove", stopScroll, { passive: true });
addEventListener("keydown", (event) => {
  if (
    ["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(
      event.key,
    )
  )
    stopScroll();
});
function scrollToTarget(target, instant = false) {
  stopScroll();
  const destinationTarget = target.id === "contact" ? document.getElementById("top") : target;
  const start = scrollY;
  const destination = () =>
    Math.max(
      0,
      Math.min(
        destinationTarget.getBoundingClientRect().top + scrollY - header.offsetHeight - 20,
        document.documentElement.scrollHeight - innerHeight,
      ),
    );
  const duration = instant
    ? 0
    : Math.min(1500, Math.max(850, Math.abs(destination() - start) * 0.5));
  const startTime = performance.now();
  const step = (now) => {
    const progress = duration ? Math.min(1, (now - startTime) / duration) : 1;
    const eased =
      progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
    window.scrollTo({
      top: start + (destination() - start) * eased,
      behavior: "instant",
    });
    if (progress < 1) scrollFrame = requestAnimationFrame(step);
    else {
      const focusTarget =
        target.id === "contact" ? target.querySelector("a") : target;
      if (!focusTarget.hasAttribute("tabindex") && focusTarget.tagName !== "A")
        focusTarget.setAttribute("tabindex", "-1");
      focusTarget.focus({ preventScroll: true });
      scrollFrame = null;
    }
  };
  scrollFrame = requestAnimationFrame(step);
}
header.addEventListener("animationend", (event) => {
  const link = event.target.closest("a.nav-wave");
  if (!link || event.animationName !== "text-wave") return;
  link.classList.remove("nav-wave");
  if (navLinks.contains(link) && navLinks.classList.contains("open")) setMenu(false);
});

document.addEventListener("click", (event) => {
  const anchor = event.target.closest("a[href^='#']");
  if (
    !anchor ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return;
  const hash = anchor.getAttribute("href");
  const target = document.getElementById(hash.slice(1));
  if (!target) return;
  event.preventDefault();
  if (!navLinks.contains(anchor)) setMenu(false);
  if (header.contains(anchor)) {
    // Restart the wave even if the same link is pressed mid animation.
    header.querySelector(".nav-wave")?.classList.remove("nav-wave");
    void anchor.offsetWidth;
    anchor.classList.add("nav-wave");
  }
  if (location.hash !== hash) history.pushState(null, "", hash);
  scrollToTarget(target);
});
function restoreHash() {
  const target = document.getElementById(location.hash.slice(1));
  if (target) scrollToTarget(target, true);
}
addEventListener("hashchange", restoreHash);
if (location.hash) addEventListener("load", restoreHash, { once: true });

import("./scripts/experience-math.mjs")
  .then(({ completedExperienceMonths }) => {
    const counter = document.getElementById("experienceYears");
    let refreshTimer;
    const updateExperience = () => {
      clearTimeout(refreshTimer);
      const periods = [
        ...document.querySelectorAll("#experience .timeline article"),
      ].map((article) => {
        const dates = article.querySelectorAll("time[datetime]");
        return { start: dates[0]?.dateTime, end: dates[1]?.dateTime };
      });
      const now = new Date();
      counter.textContent = `${Math.floor(completedExperienceMonths(periods, now) / 12)}+`;
      const midnight = Date.UTC(
        now.getUTCFullYear(),
        now.getUTCMonth(),
        now.getUTCDate() + 1,
      );
      refreshTimer = setTimeout(updateExperience, midnight - now.getTime() + 50);
    };
    updateExperience();
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) updateExperience();
    });
    addEventListener("pageshow", updateExperience);
  })
  .catch((error) =>
    console.warn("Experience counter unavailable:", error.message),
  );

import("./scripts/hero-orbit.mjs")
  .then(({ createHeroOrbit }) =>
    createHeroOrbit(document.querySelector(".identity-orbit")),
  )
  .then(subscribe)
  .catch((error) => {
    document.querySelector(".identity-orbit").dataset.renderer = "unavailable";
    console.warn(
      "3D orbit unavailable; keeping the static portrait:",
      error.message,
    );
  });
