import { placeTerms, termCount } from "./ocr-layout.mjs";

const ocrField = document.querySelector("#ocr-field");

const technicalTerms = [
  "computer vision",
  "object detection",
  "semantic segmentation",
  "instance segmentation",
  "panoptic segmentation",
  "image classification",
  "keypoint detection",
  "pose estimation",
  "optical flow",
  "depth estimation",
  "monocular depth",
  "stereo matching",
  "visual odometry",
  "camera calibration",
  "epipolar geometry",
  "homography estimation",
  "bundle adjustment",
  "image registration",
  "feature matching",
  "SIFT descriptor",
  "ORB features",
  "Harris corner",
  "Canny edge",
  "Hough transform",
  "RANSAC fitting",
  "saliency map",
  "class activation map",
  "Grad CAM",
  "CNN backbone",
  "ResNet feature map",
  "Vision Transformer",
  "Swin Transformer",
  "U Net decoder",
  "DeepLab head",
  "YOLO detector",
  "Faster R CNN",
  "Mask R CNN",
  "DETR decoder",
  "SAM prompt",
  "DINO features",
  "CLIP image encoder",
  "feature pyramid network",
  "atrous convolution",
  "dilated convolution",
  "deformable convolution",
  "depthwise convolution",
  "anchor boxes",
  "region proposal",
  "ROI pooling",
  "bounding box regression",
  "non maximum suppression",
  "IoU threshold",
  "COCO mAP",
  "Pascal VOC",
  "Dice coefficient",
  "boundary F score",
  "pixel accuracy",
  "segmentation mask",
  "mask refinement",
  "foreground extraction",
  "background subtraction",
  "edge detection",
  "corner detection",
  "object tracking",
  "multi object tracking",
  "re identification",
  "tracking by detection",
  "motion estimation",
  "scene understanding",
  "visual grounding",
  "image retrieval",
  "contrastive pretraining",
  "self supervised vision",
  "domain adaptation",
  "synthetic augmentation",
  "photometric distortion",
  "random crop",
  "color jitter",
  "mosaic augmentation",
  "cutmix augmentation",
  "label smoothing",
  "occlusion handling",
  "small object detection",
  "zero shot detection",
  "few shot segmentation",
  "open vocabulary detection",
  "weak supervision",
  "active learning",
  "annotation noise",
  "dataset bias",
  "out of distribution image",
  "adversarial patch",
  "visual benchmark",
];
let ocrResizeTimer = null;
let activeOcrTerm = null;
let ocrPointerFrame = null;
let latestPointer = null;
const supportsOcrHover = window.matchMedia("(hover: hover)");

const identity = document.querySelector(".hero-identity");
const footer = document.querySelector(".site-footer");

const shuffleTerms = (terms) => {
  const shuffled = Array.from(new Set(terms));

  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [
      shuffled[swapIndex],
      shuffled[index],
    ];
  }

  return shuffled;
};

// Measure the printed lines, not the column or the empty space after each line.
const getContentBoxes = () => {
  const boxes = [];
  const add = (rect) => {
    if (!rect.width || !rect.height) return;
    boxes.push({
      left: rect.left - 12,
      right: rect.right + 12,
      top: rect.top + scrollY - 8,
      bottom: rect.bottom + scrollY + 8,
    });
  };
  const range = document.createRange();
  const content = document.querySelector(".cv-content");
  const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const node = walker.currentNode;
    if (!node.textContent.trim() || node.parentElement.closest("a, button, figure"))
      continue;
    range.selectNodeContents(node);
    for (const rect of range.getClientRects()) add(rect);
  }
  for (const el of content.querySelectorAll("a, button, figure")) {
    for (const rect of el.getClientRects()) add(rect);
  }
  const dividers = content.querySelectorAll(
    ".section-heading, .paper + .paper, .timeline article",
  );
  for (const el of dividers) {
    const rect = el.getBoundingClientRect();
    if (!rect.height) continue;
    const y = (el.classList.contains("paper") ? rect.top : rect.bottom) + scrollY;
    boxes.push({ left: rect.left, right: rect.right, top: y - 5, bottom: y + 5 });
  }

  // Reserve the portrait's whole travel path, even after a resize mid scroll.
  const style = getComputedStyle(identity);
  if (style.position === "sticky") {
    const profile = identity.getBoundingClientRect();
    const layout = identity.parentElement;
    const bounds = layout.getBoundingClientRect();
    const limit = bounds.bottom - parseFloat(getComputedStyle(layout).paddingBottom);
    const lastBottom = footer.getBoundingClientRect().bottom - innerHeight +
      parseFloat(style.top) + profile.height;
    boxes.push({
      left: profile.left - 12,
      right: profile.right + 12,
      top: bounds.top + scrollY,
      bottom: Math.max(profile.bottom, Math.min(limit, lastBottom)) + scrollY + 8,
    });
  } else {
    for (const el of identity.children) add(el.getBoundingClientRect());
  }
  return boxes;
};

const samples = shuffleTerms(technicalTerms).map(text => ({
  text,
  size: Math.random(),
  jitter: Math.random() - 0.5,
  offset: Math.random(),
  opacity: 0.68 + Math.random() * 0.18,
}));

const createOcrField = () => {
  if (!ocrField) return;

  const pageWidth = document.documentElement.clientWidth;
  const pageHeight = footer.getBoundingClientRect().top + window.scrollY;
  const desiredCount = termCount(pageWidth, pageHeight);
  const top = document.querySelector(".site-header").offsetHeight;
  const contentBoxes = getContentBoxes();

  ocrField.style.height = `${pageHeight}px`;
  setActiveOcrTerm(null);
  const terms = samples.slice(0, desiredCount).map(({ text, size, opacity }) => {
    const term = document.createElement("span");
    term.className = "ocr-term";
    term.textContent = text;
    term.style.fontSize = `${13 + size * (pageWidth < 700 ? 4 : 7)}px`;
    term.style.setProperty("--idle-opacity", opacity);
    return term;
  });
  ocrField.replaceChildren(...terms);
  // Batch size reads before writing positions. Scrolling only uses cached boxes.
  const items = terms.map((term, index) => {
    const { width, height } = term.getBoundingClientRect();
    const { jitter, offset } = samples[index];
    return { width, height, jitter, offset };
  });
  const placements = placeTerms(items, contentBoxes, pageWidth, pageHeight, top);
  for (const { index, box } of placements) {
    const term = terms[index];
    term.style.left = `${box.left}px`;
    term.style.top = `${box.top}px`;
    term.ocrBox = box;
  }
  for (const term of terms) {
    if (!term.ocrBox) term.remove();
  }
};

const setActiveOcrTerm = (term) => {
  if (activeOcrTerm === term) return;
  if (activeOcrTerm) activeOcrTerm.classList.remove("is-revealed");
  activeOcrTerm = term;
  if (activeOcrTerm) activeOcrTerm.classList.add("is-revealed");
};

const getHoveredOcrTerm = ({ x, y }) => {
  if (!ocrField || !supportsOcrHover.matches) return null;

  const pageY = y + window.scrollY;
  let bestTerm = null;
  let bestDistance = Infinity;

  for (const term of ocrField.children) {
    const box = term.ocrBox;
    if (!box) continue;

    const left = box.left - 18;
    const right = box.right + 18;
    const top = box.top - 18;
    const bottom = box.bottom + 18;

    if (x < left || x > right || pageY < top || pageY > bottom) continue;

    const centerX = (left + right) / 2;
    const centerY = (top + bottom) / 2;
    const distance = Math.hypot(x - centerX, pageY - centerY);

    if (distance < bestDistance) {
      bestDistance = distance;
      bestTerm = term;
    }
  }

  return bestTerm;
};

const updateOcrHover = () => {
  ocrPointerFrame = null;
  setActiveOcrTerm(latestPointer ? getHoveredOcrTerm(latestPointer) : null);
};

const scheduleOcrHover = (event) => {
  if (!supportsOcrHover.matches) return;

  latestPointer = {
    x: event.clientX,
    y: event.clientY,
  };

  if (!ocrPointerFrame) {
    ocrPointerFrame = window.requestAnimationFrame(updateOcrHover);
  }
};

function scheduleLayout() {
  window.clearTimeout(ocrResizeTimer);
  ocrResizeTimer = window.setTimeout(createOcrField, 160);
}

// Coalesce font loading, viewport changes and expanding publication figures.
document.fonts.ready.then(scheduleLayout);
new ResizeObserver(scheduleLayout).observe(document.querySelector("main"));

window.addEventListener(
  "resize",
  () => {
    setActiveOcrTerm(null);
    latestPointer = null;
    scheduleLayout();
  },
  { passive: true },
);

window.addEventListener("pointermove", scheduleOcrHover, { passive: true });
window.addEventListener(
  "pointerleave",
  () => {
    latestPointer = null;
    setActiveOcrTerm(null);
  },
  { passive: true },
);

window.addEventListener(
  "scroll",
  () => {
    if (latestPointer && !ocrPointerFrame)
      ocrPointerFrame = requestAnimationFrame(updateOcrHover);
  },
  { passive: true },
);
