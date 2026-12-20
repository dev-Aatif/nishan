import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Copy,
  Download,
  Droplet,
  Eye,
  EyeOff,
  Grid2x2,
  ImagePlus,
  Moon,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Square,
  Stamp,
  Sun,
  Trash2,
  Tv,
  Undo2,
  Upload,
  Waves,
} from 'lucide-react';
import { ONBOARDING_KEY, RetroOnboarding } from './components/RetroOnboarding';
import {
  clamp01,
  createRedact,
  hitTestRedact,
  hitTestResizeHandle,
  moveRedact,
  resizeRedact,
} from './engine/annotations';
import { inspectImageMetadata } from './engine/metadata';
import {
  copyPngBlobToClipboard,
  downloadBlob,
  exportCleanPngBlob,
  renderRedactedScreenshot,
} from './engine/renderCanvas';
import { generateSampleReceipt, loadRealSamplePhoto } from './engine/sampleScreenshot';
import { scanImageForSecrets } from './engine/secretScanner';
import { auditRedactionSecurity, verifyCleanExport } from './engine/securityAudit';
import type {
  DetectedSecret,
  MetadataReport,
  PrivacyReceipt,
  RedactAnnotation,
  RedactStrength,
  RedactStyle,
  ResizeHandle,
  UiTheme,
} from './types';

const THEME_STORAGE_KEY = 'nishan_theme_v1';

const STYLE_OPTIONS: Array<{
  id: RedactStyle;
  label: string;
  shortcut: string;
  icon: React.ReactNode;
}> = [
  { id: 'pixelate', label: 'Pixelate', shortcut: '1', icon: <Grid2x2 size={14} /> },
  { id: 'blur', label: 'Blur', shortcut: '2', icon: <Droplet size={14} /> },
  { id: 'solid', label: 'Solid', shortcut: '3', icon: <Square size={14} /> },
  { id: 'noise', label: 'Noise', shortcut: '4', icon: <Waves size={14} /> },
  { id: 'stamp', label: 'Stamp', shortcut: '5', icon: <Stamp size={14} /> },
];

const STRENGTH_OPTIONS: Array<{ id: RedactStrength; label: string }> = [
  { id: 'light', label: 'Light' },
  { id: 'medium', label: 'Medium' },
  { id: 'heavy', label: 'Heavy' },
];

type DragState =
  | {
      mode: 'move';
      id: string;
      lastX: number;
      lastY: number;
    }
  | {
      mode: 'resize';
      id: string;
      handle: ResizeHandle;
    }
  | {
      mode: 'redact';
      startX: number;
      startY: number;
      curX: number;
      curY: number;
    };

function getInitialTheme(): UiTheme {
  if (typeof window === 'undefined') return 'dark';
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'dark';
}

function getInitialOnboarding(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(ONBOARDING_KEY) !== '1';
  } catch {
    return true;
  }
}

function makeId(prefix = 'r'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function loadImageFromBuffer(buffer: ArrayBuffer, mimeType: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const blob = new Blob([buffer], { type: mimeType || 'image/png' });
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not decode image file.'));
    };
    img.src = url;
  });
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function App() {
  const [theme, setTheme] = useState<UiTheme>(() => getInitialTheme());
  const [showOnboarding, setShowOnboarding] = useState<boolean>(() => getInitialOnboarding());
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [sourceBuffer, setSourceBuffer] = useState<ArrayBuffer | null>(null);
  const [sourceMime, setSourceMime] = useState<string>('image/png');
  const [sourceName, setSourceName] = useState<string>('screenshot.png');
  const [metadataReport, setMetadataReport] = useState<MetadataReport | null>(null);
  const [stripMetadata, setStripMetadata] = useState<boolean>(true);

  const [redacts, setRedacts] = useState<RedactAnnotation[]>([]);
  const [history, setHistory] = useState<RedactAnnotation[][]>([]);
  const [detectedSecrets, setDetectedSecrets] = useState<DetectedSecret[]>([]);
  const [hasScanned, setHasScanned] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanProgress, setScanProgress] = useState(0);

  const [activeStyle, setActiveStyle] = useState<RedactStyle>('solid');
  const [activeStrength, setActiveStrength] = useState<RedactStrength>('medium');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isPeeking, setIsPeeking] = useState(false);
  const [receipt, setReceipt] = useState<PrivacyReceipt | null>(null);

  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isMoving, setIsMoving] = useState(false);
  const [hoverHandle, setHoverHandle] = useState<ResizeHandle | null>(null);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const scanRunIdRef = useRef(0);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
    }, 2600);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const resetWorkspaceForNewImage = useCallback(
    (
      loaded: HTMLImageElement,
      buffer: ArrayBuffer,
      mime: string,
      name: string,
      report: MetadataReport
    ) => {
      scanRunIdRef.current += 1;
      setIsScanning(false);
      setScanProgress(0);
      setHoverHandle(null);
      setImage(loaded);
      setSourceBuffer(buffer);
      setSourceMime(mime);
      setSourceName(name);
      setMetadataReport(report);
      setRedacts([]);
      setHistory([]);
      setDetectedSecrets([]);
      setHasScanned(false);
      setSelectedId(null);
      setIsPeeking(false);
      setReceipt(null);
    },
    []
  );

  const handleFile = useCallback(
    async (file: File) => {
      if (!file.type.startsWith('image/')) {
        showToast('Please choose a PNG, JPEG, or WebP screenshot');
        return;
      }
      try {
        const buffer = await file.arrayBuffer();
        const report = inspectImageMetadata(buffer);
        const loaded = await loadImageFromBuffer(buffer, file.type);
        resetWorkspaceForNewImage(
          loaded,
          buffer,
          file.type || 'image/png',
          file.name || 'screenshot.png',
          report
        );
      } catch {
        showToast('Could not decode image file');
      }
    },
    [resetWorkspaceForNewImage, showToast]
  );

  const handleTryReceipt = useCallback(async () => {
    try {
      const sample = await generateSampleReceipt();
      const report = inspectImageMetadata(sample.buffer);
      resetWorkspaceForNewImage(sample.image, sample.buffer, 'image/png', sample.filename, report);
      showToast('Receipt loaded — click Scan for Secrets or drag manually');
    } catch {
      showToast('Could not generate sample receipt');
    }
  }, [resetWorkspaceForNewImage, showToast]);

  const handleTryPhoto = useCallback(async () => {
    try {
      const sample = await loadRealSamplePhoto();
      const report = inspectImageMetadata(sample.buffer);
      resetWorkspaceForNewImage(sample.image, sample.buffer, 'image/jpeg', sample.filename, report);
      showToast('Photo loaded — drag over faces or laptop screen & inspect EXIF/GPS tags');
    } catch {
      showToast('Could not load sample photo');
    }
  }, [resetWorkspaceForNewImage, showToast]);

  // Global Cmd/Ctrl+V paste listener
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          if (blob) {
            e.preventDefault();
            void handleFile(blob);
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFile]);

  const renderPreview = useCallback(
    (draftBox: { x: number; y: number; width: number; height: number } | null = null) => {
      if (!image || !canvasRef.current) return;
      renderRedactedScreenshot(canvasRef.current, image, redacts, {
        selectedId,
        peekOriginal: isPeeking,
        draftRedact: draftBox
          ? { ...draftBox, style: activeStyle, strength: activeStrength }
          : null,
      });
    },
    [image, redacts, selectedId, isPeeking, activeStyle, activeStrength]
  );

  useEffect(() => {
    renderPreview();
  }, [renderPreview]);

  const pushHistory = useCallback((snapshot: RedactAnnotation[]) => {
    setHistory((prev) => [...prev.slice(-29), snapshot]);
  }, []);

  const handleScanSecrets = useCallback(async () => {
    if (!image || isScanning) return;
    const runId = ++scanRunIdRef.current;
    setIsScanning(true);
    setScanProgress(8);
    try {
      const hits = await scanImageForSecrets(image, (pct) => {
        if (scanRunIdRef.current === runId) {
          setScanProgress(pct);
        }
      });
      if (scanRunIdRef.current !== runId) return;

      setDetectedSecrets(hits);
      setHasScanned(true);

      if (hits.length === 0) {
        showToast('No secret patterns found via local OCR');
        return;
      }

      const defaultAutoStyle: RedactStyle =
        activeStyle === 'stamp' || activeStyle === 'noise' ? activeStyle : 'solid';

      const existingIds = new Set(redacts.map((r) => r.id));
      const additions: RedactAnnotation[] = [];
      for (const hit of hits) {
        const autoId = `auto-${hit.id}`;
        if (!existingIds.has(autoId)) {
          additions.push({
            id: autoId,
            x: hit.x,
            y: hit.y,
            width: hit.width,
            height: hit.height,
            style: defaultAutoStyle,
            strength: 'medium',
            source: 'auto',
            secretCategory: hit.category,
            secretLabel: hit.categoryLabel,
            maskedPreview: hit.maskedText,
          });
        }
      }

      if (additions.length > 0) {
        pushHistory(redacts);
        setRedacts([...redacts, ...additions]);
      }

      setReceipt(null);
      showToast(`Detected & redacted ${hits.length} secret${hits.length === 1 ? '' : 's'} locally`);
    } catch {
      if (scanRunIdRef.current === runId) {
        showToast('Local OCR scanner failed on this image');
      }
    } finally {
      if (scanRunIdRef.current === runId) {
        setIsScanning(false);
      }
    }
  }, [image, isScanning, activeStyle, redacts, pushHistory, showToast]);

  const toggleDetectedSecret = (secret: DetectedSecret) => {
    const autoId = `auto-${secret.id}`;
    const exists = redacts.some((r) => r.id === autoId);
    pushHistory(redacts);
    if (exists) {
      setRedacts((prev) => prev.filter((r) => r.id !== autoId));
      if (selectedId === autoId) setSelectedId(null);
    } else {
      const style: RedactStyle =
        activeStyle === 'stamp' || activeStyle === 'noise' ? activeStyle : 'solid';
      setRedacts((prev) => [
        ...prev,
        {
          id: autoId,
          x: secret.x,
          y: secret.y,
          width: secret.width,
          height: secret.height,
          style,
          strength: 'medium',
          source: 'auto',
          secretCategory: secret.category,
          secretLabel: secret.categoryLabel,
          maskedPreview: secret.maskedText,
        },
      ]);
      setSelectedId(autoId);
    }
    setReceipt(null);
  };

  const handleHardenAll = () => {
    pushHistory(redacts);
    setRedacts((prev) => prev.map((r) => ({ ...r, style: 'solid', strength: 'heavy' })));
    setActiveStyle('solid');
    setReceipt(null);
    showToast('Hardened all boxes to Solid Blackout');
  };

  const handleUndo = useCallback(() => {
    if (history.length === 0) return;
    const last = history[history.length - 1];
    setHistory(history.slice(0, -1));
    setRedacts(last);
    setSelectedId(null);
    setReceipt(null);
  }, [history]);

  const handleDeleteSelected = useCallback(() => {
    if (!selectedId) return;
    pushHistory(redacts);
    setRedacts((prev) => prev.filter((r) => r.id !== selectedId));
    setSelectedId(null);
    setReceipt(null);
  }, [selectedId, redacts, pushHistory]);

  const handleClearAll = useCallback(() => {
    if (redacts.length === 0) return;
    pushHistory(redacts);
    setRedacts([]);
    setSelectedId(null);
    setReceipt(null);
  }, [redacts, pushHistory]);

  const metaCount = metadataReport?.entries.length ?? 0;

  const handleCopyPng = useCallback(async () => {
    if (!image || isExporting) return;
    setIsExporting(true);
    try {
      const blobPromise = exportCleanPngBlob(image, redacts);
      await copyPngBlobToClipboard(blobPromise);
      const blob = await blobPromise;
      const verified = await verifyCleanExport(sourceBuffer, metaCount, blob, redacts.length);
      setReceipt(verified);
      showToast('Copied verified, metadata-free PNG to clipboard');
    } catch {
      try {
        const blob = await exportCleanPngBlob(image, redacts);
        downloadBlob(blob, `${stripExtension(sourceName)}-redacted.png`);
        const verified = await verifyCleanExport(sourceBuffer, metaCount, blob, redacts.length);
        setReceipt(verified);
        showToast('Clipboard blocked, downloaded clean PNG');
      } catch {
        showToast('PNG export failed in this browser');
      }
    } finally {
      setIsExporting(false);
    }
  }, [image, redacts, isExporting, sourceBuffer, metaCount, sourceName, showToast]);

  const handleDownload = useCallback(async () => {
    if (!image || isExporting) return;
    setIsExporting(true);
    try {
      const shouldStrip = stripMetadata || redacts.length > 0;
      if (!shouldStrip && sourceBuffer) {
        const blob = new Blob([sourceBuffer], { type: sourceMime });
        downloadBlob(blob, sourceName);
        showToast('Downloaded original file (metadata kept)');
      } else {
        const blob = await exportCleanPngBlob(image, redacts);
        const suffix = redacts.length > 0 ? '-redacted' : '-clean';
        downloadBlob(blob, `${stripExtension(sourceName)}${suffix}.png`);
        const verified = await verifyCleanExport(sourceBuffer, metaCount, blob, redacts.length);
        setReceipt(verified);
        showToast('Downloaded verified clean PNG');
      }
    } catch {
      showToast('Export failed');
    } finally {
      setIsExporting(false);
    }
  }, [
    image,
    isExporting,
    stripMetadata,
    redacts,
    sourceBuffer,
    sourceMime,
    sourceName,
    metaCount,
    showToast,
  ]);

  // Keyboard shortcuts (including Hold Space to Peek)
  useEffect(() => {
    if (!image) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        void handleCopyPng();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        handleUndo();
        return;
      }

      const target = e.target as HTMLElement | null;
      const inControl =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'BUTTON';

      if (e.code === 'Space' && !inControl) {
        e.preventDefault();
        if (!e.repeat) setIsPeeking(true);
        return;
      }

      if (e.key === '1') setActiveStyle('pixelate');
      else if (e.key === '2') setActiveStyle('blur');
      else if (e.key === '3') setActiveStyle('solid');
      else if (e.key === '4') setActiveStyle('noise');
      else if (e.key === '5') setActiveStyle('stamp');
      else if (e.key.toLowerCase() === 's' && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        void handleScanSecrets();
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedId) {
        e.preventDefault();
        handleDeleteSelected();
      } else if (e.key === 'Escape') {
        setSelectedId(null);
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        setIsPeeking(false);
      }
    };

    const onBlur = () => setIsPeeking(false);

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [image, selectedId, handleCopyPng, handleUndo, handleScanSecrets, handleDeleteSelected]);

  const getNormalizedCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: clamp01((e.clientX - rect.left) / rect.width),
      y: clamp01((e.clientY - rect.top) / rect.height),
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image || !canvasRef.current || isPeeking) return;
    canvasRef.current.setPointerCapture(e.pointerId);
    const { x, y } = getNormalizedCoords(e);
    const w = image.naturalWidth || image.width || 1280;
    const h = image.naturalHeight || image.height || 800;
    const currentSelected = selectedId ? redacts.find((r) => r.id === selectedId) : undefined;

    if (currentSelected) {
      const handle = hitTestResizeHandle(currentSelected, x, y, w / Math.max(1, h));
      if (handle) {
        pushHistory(redacts);
        setHoverHandle(handle);
        setIsMoving(false);
        dragRef.current = { mode: 'resize', id: currentSelected.id, handle };
        return;
      }
    }

    const hitId = hitTestRedact(redacts, x, y);
    if (hitId) {
      pushHistory(redacts);
      setSelectedId(hitId);
      setHoverHandle(null);
      setIsMoving(true);
      dragRef.current = { mode: 'move', id: hitId, lastX: x, lastY: y };
      return;
    }

    setSelectedId(null);
    setHoverHandle(null);
    dragRef.current = { mode: 'redact', startX: x, startY: y, curX: x, curY: y };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!image) return;
    const drag = dragRef.current;
    const { x, y } = getNormalizedCoords(e);

    if (!drag) {
      const currentSelected = selectedId ? redacts.find((r) => r.id === selectedId) : undefined;
      if (currentSelected && !isPeeking) {
        const w = image.naturalWidth || image.width || 1280;
        const h = image.naturalHeight || image.height || 800;
        const nextHandle = hitTestResizeHandle(currentSelected, x, y, w / Math.max(1, h));
        if (nextHandle !== hoverHandle) {
          setHoverHandle(nextHandle);
        }
      } else if (hoverHandle !== null) {
        setHoverHandle(null);
      }
      return;
    }

    if (drag.mode === 'resize') {
      setRedacts((prev) =>
        prev.map((r) => (r.id === drag.id ? resizeRedact(r, drag.handle, x, y) : r))
      );
      setReceipt(null);
      return;
    }

    if (drag.mode === 'move') {
      const dx = x - drag.lastX;
      const dy = y - drag.lastY;
      drag.lastX = x;
      drag.lastY = y;
      setRedacts((prev) => prev.map((r) => (r.id === drag.id ? moveRedact(r, dx, dy) : r)));
      setReceipt(null);
      return;
    }

    drag.curX = x;
    drag.curY = y;
    renderPreview({
      x: Math.min(drag.startX, x),
      y: Math.min(drag.startY, y),
      width: Math.abs(x - drag.startX),
      height: Math.abs(y - drag.startY),
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (canvasRef.current?.hasPointerCapture(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }

    if (drag.mode === 'redact') {
      const { x, y } = getNormalizedCoords(e);
      const created = createRedact(
        makeId(),
        drag.startX,
        drag.startY,
        x,
        y,
        activeStyle,
        activeStrength
      );
      if (created) {
        pushHistory(redacts);
        setRedacts((prev) => [...prev, { ...created, source: 'manual' }]);
        setSelectedId(created.id);
        setReceipt(null);
      } else {
        renderPreview(null);
      }
    }

    setIsMoving(false);
    dragRef.current = null;
  };

  const selectedRedact = useMemo(
    () => redacts.find((r) => r.id === selectedId) ?? null,
    [redacts, selectedId]
  );

  const effectiveStyle = selectedRedact ? selectedRedact.style : activeStyle;
  const effectiveStrength = selectedRedact ? selectedRedact.strength : activeStrength;
  const supportsStrength =
    effectiveStyle === 'pixelate' || effectiveStyle === 'blur' || effectiveStyle === 'noise';

  const selectStyle = (style: RedactStyle) => {
    setActiveStyle(style);
    if (selectedRedact) {
      pushHistory(redacts);
      setRedacts((prev) =>
        prev.map((r) => (r.id === selectedRedact.id ? { ...r, style } : r))
      );
      setReceipt(null);
    }
  };

  const selectStrength = (strength: RedactStrength) => {
    setActiveStrength(strength);
    if (selectedRedact) {
      pushHistory(redacts);
      setRedacts((prev) =>
        prev.map((r) => (r.id === selectedRedact.id ? { ...r, strength } : r))
      );
      setReceipt(null);
    }
  };

  const hiddenFileInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*"
      hidden
      onChange={(e) => {
        const file = e.target.files?.[0];
        if (file) void handleFile(file);
        e.target.value = '';
      }}
    />
  );

  const logoBlock = (
    <div className="nishan-brand">
      <span className="nishan-wordmark">Nishan</span>
      <span className="nishan-urdu" lang="ur">
        نشان
      </span>
    </div>
  );

  const themeToggleBtn = (
    <button
      type="button"
      className="nishan-btn nishan-btn-ghost"
      onClick={() => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))}
      aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
      title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
    >
      {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
      <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
    </button>
  );

  const dismissOnboarding = useCallback(() => {
    setShowOnboarding(false);
    try {
      window.localStorage.setItem(ONBOARDING_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }, []);

  // SCREEN 0: 80s ONBOARDING DECK
  if (showOnboarding && !image) {
    return (
      <div className="nishan-shell">
        <header className="nishan-empty-header">
          <div className="nishan-header-left" aria-hidden="true" />
          <div className="nishan-header-center">{logoBlock}</div>
          <div className="nishan-header-right">{themeToggleBtn}</div>
        </header>
        <RetroOnboarding onComplete={dismissOnboarding} />
      </div>
    );
  }

  // SCREEN 1: EMPTY / DROPZONE
  if (!image) {
    return (
      <div
        className="nishan-shell"
        onDragOver={(e) => {
          e.preventDefault();
          setIsDraggingFile(true);
        }}
        onDragLeave={() => setIsDraggingFile(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDraggingFile(false);
          const file = e.dataTransfer.files?.[0];
          if (file) void handleFile(file);
        }}
      >
        {hiddenFileInput}

        <header className="nishan-empty-header">
          <div className="nishan-header-left">
            <button
              type="button"
              className="nishan-btn nishan-btn-ghost"
              onClick={() => setShowOnboarding(true)}
              title="Replay 80s cassette intro"
            >
              <Tv size={15} />
              <span>Intro</span>
            </button>
          </div>
          <div className="nishan-header-center">{logoBlock}</div>
          <div className="nishan-header-right">{themeToggleBtn}</div>
        </header>

        <main className="nishan-empty-main">
          <div className="nishan-empty-hero">
            <h1 className="nishan-empty-title">Auto-detect secrets &amp; scrub screenshot leaks.</h1>
            <p className="nishan-empty-sub">
              In-browser OCR catches API keys, database URIs, tokens, IPs, emails, and phones on
              your screenshots, hardens against Depix attacks, and strips hidden metadata.
            </p>
          </div>

          <div className={`nishan-dropzone ${isDraggingFile ? 'is-dragging' : ''}`}>
            <div className="nishan-drop-icon" aria-hidden="true">
              <ImagePlus size={22} />
            </div>
            <p className="nishan-drop-title">
              Press <kbd>Cmd/Ctrl + V</kbd> to paste a screenshot, or drop an image here
            </p>
            <p className="nishan-drop-hint">Runs offline in browser memory</p>
            <div className="nishan-drop-actions">
              <button
                type="button"
                className="nishan-btn nishan-btn-primary"
                onClick={() => fileInputRef.current?.click()}
              >
                <Upload size={15} />
                <span>Choose image</span>
              </button>
              <button
                type="button"
                className="nishan-btn nishan-btn-secondary"
                onClick={() => void handleTryReceipt()}
              >
                <Sparkles size={15} />
                <span>Try receipt sample</span>
              </button>
              <button
                type="button"
                className="nishan-btn nishan-btn-secondary"
                onClick={() => void handleTryPhoto()}
              >
                <Camera size={15} />
                <span>Try real photo</span>
              </button>
            </div>
          </div>

          <div className="nishan-pillars" aria-label="Core capabilities">
            <div className="nishan-pillar-item">
              <ScanSearch size={16} className="nishan-pillar-icon" />
              <div className="nishan-pillar-text">
                <strong>Local Secret Scanner</strong>
                <span>1-click WASM OCR finds keys, DB URIs, IPs, and emails.</span>
              </div>
            </div>
            <div className="nishan-pillar-item">
              <EyeOff size={16} className="nishan-pillar-icon" />
              <div className="nishan-pillar-text">
                <strong>Anti-Depix Guard</strong>
                <span>5 destructive modes + warning on reversible mosaic blur.</span>
              </div>
            </div>
            <div className="nishan-pillar-item">
              <ShieldCheck size={16} className="nishan-pillar-icon" />
              <div className="nishan-pillar-text">
                <strong>Verified Scrub Receipt</strong>
                <span>Strips EXIF/PNG chunks with SHA-256 export proof.</span>
              </div>
            </div>
          </div>
        </main>

        {toast && (
          <div className="nishan-toast" role="status" aria-live="polite">
            <Check size={14} />
            <span>{toast}</span>
          </div>
        )}
      </div>
    );
  }

  // SCREEN 2: FULL WINNING STACK STUDIO
  const imgW = image.naturalWidth || image.width;
  const imgH = image.naturalHeight || image.height;
  const willStrip = stripMetadata || redacts.length > 0;
  const audit = auditRedactionSecurity(redacts, metaCount, willStrip);
  const effectiveResizeHandle = selectedId ? hoverHandle : null;
  const resizeCursorClass =
    effectiveResizeHandle === 'nw' || effectiveResizeHandle === 'se'
      ? 'is-resizing-nwse'
      : effectiveResizeHandle === 'ne' || effectiveResizeHandle === 'sw'
        ? 'is-resizing-nesw'
        : '';

  return (
    <div
      className="nishan-shell"
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        const file = e.dataTransfer.files?.[0];
        if (file) void handleFile(file);
      }}
    >
      {hiddenFileInput}

      {/* Minimal 3-Column Header with Centered Logo */}
      <header className="nishan-topbar">
        <div className="nishan-header-left">
          <button
            type="button"
            className="nishan-btn nishan-btn-ghost"
            onClick={() => {
              scanRunIdRef.current += 1;
              setIsScanning(false);
              setScanProgress(0);
              setHoverHandle(null);
              setImage(null);
              setSourceBuffer(null);
              setMetadataReport(null);
              setRedacts([]);
              setHistory([]);
              setDetectedSecrets([]);
              setHasScanned(false);
              setSelectedId(null);
              setReceipt(null);
            }}
            title="Start with another image"
          >
            <ArrowLeft size={15} />
            <span>New</span>
          </button>
        </div>

        <div className="nishan-header-center">{logoBlock}</div>

        <div className="nishan-header-right">{themeToggleBtn}</div>
      </header>

      {/* Main Studio: Left Redact Sidebar + Center Canvas + Right Scanner/Metadata Sidebar */}
      <div className="nishan-studio-body">
        <aside className="nishan-sidebar nishan-sidebar-left" aria-label="Redaction and export controls">
          {/* 1. Redact Style + Anti-Depix Audit */}
          <section className="nishan-side-section">
            <div className="nishan-side-head">
              <span className="nishan-side-label">Redact Style</span>
              <span className="nishan-side-meta">{redacts.length} boxes</span>
            </div>

            <div className="nishan-style-list" role="toolbar" aria-label="Redaction styles">
              {STYLE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  className={`nishan-style-btn ${effectiveStyle === opt.id ? 'is-active' : ''}`}
                  onClick={() => selectStyle(opt.id)}
                >
                  <span className="nishan-btn-inner">
                    {opt.icon}
                    <span>{opt.label}</span>
                  </span>
                  <kbd className="nishan-kbd">{opt.shortcut}</kbd>
                </button>
              ))}
            </div>

            {supportsStrength && (
              <div className="nishan-strength-wrap">
                <span className="nishan-side-sublabel">Strength</span>
                <div className="nishan-segmented" role="group" aria-label="Redaction strength">
                  {STRENGTH_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      className={effectiveStrength === opt.id ? 'is-selected' : ''}
                      onClick={() => selectStrength(opt.id)}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Anti-Depix Security Audit Banner */}
            <div className={`nishan-audit-box is-${audit.grade}`}>
              <div className="nishan-audit-head">
                {audit.grade === 'hardened' ? (
                  <ShieldCheck size={14} />
                ) : (
                  <ShieldAlert size={14} />
                )}
                <strong>
                  {audit.grade === 'hardened'
                    ? 'Security: Hardened'
                    : audit.grade === 'moderate'
                      ? 'Depix Risk Detected'
                      : 'Metadata Exposed'}
                </strong>
              </div>
              <p className="nishan-audit-msg">{audit.message}</p>
              {audit.weakCount > 0 && (
                <button
                  type="button"
                  className="nishan-btn nishan-btn-secondary nishan-btn-sm"
                  onClick={handleHardenAll}
                >
                  Harden all to Solid
                </button>
              )}
            </div>

            <div className="nishan-side-actions">
              <button
                type="button"
                className="nishan-btn nishan-btn-secondary"
                onClick={handleUndo}
                disabled={history.length === 0}
                title="Undo (Cmd/Ctrl+Z)"
              >
                <Undo2 size={14} />
                <span>Undo</span>
                <kbd className="nishan-kbd">⌘Z</kbd>
              </button>
              <button
                type="button"
                className="nishan-btn nishan-btn-secondary"
                onClick={handleClearAll}
                disabled={redacts.length === 0}
                title="Clear all redactions"
              >
                <span>Clear</span>
              </button>
            </div>

            {selectedRedact && (
              <button
                type="button"
                className="nishan-btn nishan-btn-danger-ghost"
                onClick={handleDeleteSelected}
              >
                <Trash2 size={14} />
                <span>Delete selected box</span>
              </button>
            )}
          </section>

          {/* 2. Export + Verifiable Privacy Receipt */}
          <section className="nishan-side-export">
            {receipt && (
              <div className="nishan-receipt" aria-label="Verified scrub receipt">
                <div className="nishan-receipt-head">
                  <ShieldCheck size={13} />
                  <span>Verified Scrub Receipt</span>
                </div>
                <div className="nishan-receipt-line">
                  <span>Metadata</span>
                  <code>
                    {receipt.originalMetaCount} -&gt; {receipt.cleanMetaCount}
                  </code>
                </div>
                <div className="nishan-receipt-line">
                  <span>Clean SHA-256</span>
                  <code>{receipt.cleanHash}</code>
                </div>
              </div>
            )}

            <button
              type="button"
              className="nishan-btn nishan-btn-primary nishan-btn-full"
              onClick={() => void handleCopyPng()}
              disabled={isExporting}
              aria-busy={isExporting}
              title="Copy clean PNG to clipboard (Cmd/Ctrl+Shift+C)"
            >
              <span className="nishan-btn-inner">
                <Copy size={15} />
                <span>{isExporting ? 'Copying...' : 'Copy PNG'}</span>
              </span>
              <kbd className="nishan-kbd">⌘⇧C</kbd>
            </button>

            <button
              type="button"
              className="nishan-btn nishan-btn-secondary nishan-btn-full"
              onClick={() => void handleDownload()}
              disabled={isExporting}
            >
              <span className="nishan-btn-inner">
                <Download size={15} />
                <span>Download</span>
              </span>
              <kbd className="nishan-kbd">.png</kbd>
            </button>

            <span className="nishan-dim-readout">
              {imgW} × {imgH} px
            </span>
          </section>
        </aside>

        {/* Full-Height Interactive Canvas Stage */}
        <main className="nishan-stage">
          <div className="nishan-stage-bar">
            {isPeeking ? (
              <span className="nishan-peek-alert">Original (Unredacted)</span>
            ) : (
              <span className="nishan-stage-hint">
                Click Scan for Secrets or drag across any sensitive text
              </span>
            )}

            {redacts.length > 0 && (
              <button
                type="button"
                className={`nishan-btn nishan-btn-secondary nishan-peek-btn ${
                  isPeeking ? 'is-peeking' : ''
                }`}
                onPointerDown={() => setIsPeeking(true)}
                onPointerUp={() => setIsPeeking(false)}
                onPointerLeave={() => setIsPeeking(false)}
                onPointerCancel={() => setIsPeeking(false)}
                title="Hold Space or press and hold to compare with original"
              >
                <Eye size={14} />
                <span>Hold Space to Peek</span>
              </button>
            )}
          </div>

          <div className="nishan-canvas-wrap">
            <canvas
              ref={canvasRef}
              className={`nishan-canvas ${isMoving ? 'is-moving' : ''} ${resizeCursorClass}`.trim()}
              aria-label="Screenshot redaction canvas"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerLeave={() => {
                if (!dragRef.current) setHoverHandle(null);
              }}
            />
            {isScanning && <div className="nishan-scan-beam" aria-hidden="true" />}
          </div>
        </main>

        {/* Right Sidebar: Secret Scanner + Metadata Scrubber */}
        <aside className="nishan-sidebar nishan-sidebar-right" aria-label="Secret scanner and metadata">
          {/* 1. Local OCR Secret Scanner */}
          <section className="nishan-side-section">
            <div className="nishan-side-head">
              <span className="nishan-side-label">Secret Scanner</span>
              {hasScanned && (
                <span className="nishan-side-meta">{detectedSecrets.length} caught</span>
              )}
            </div>

            <button
              type="button"
              className="nishan-btn nishan-btn-primary nishan-btn-full"
              onClick={() => void handleScanSecrets()}
              disabled={isScanning}
              aria-busy={isScanning}
              title="Scan screenshot locally with OCR (shortcut S)"
            >
              <span className="nishan-btn-inner">
                <ScanSearch size={15} />
                <span>{isScanning ? `Scanning ${scanProgress}%` : 'Scan for Secrets'}</span>
              </span>
              <kbd className="nishan-kbd">S</kbd>
            </button>

            {isScanning && (
              <div className="nishan-progress-track" aria-hidden="true">
                <div
                  className="nishan-progress-fill"
                  style={{ transform: `scaleX(${scanProgress / 100})` }}
                />
              </div>
            )}

            {detectedSecrets.length > 0 && (
              <div className="nishan-secret-list" aria-label="Detected secrets checklist">
                {detectedSecrets.map((sec) => {
                  const autoId = `auto-${sec.id}`;
                  const active = redacts.some((r) => r.id === autoId);
                  return (
                    <div
                      key={sec.id}
                      className={`nishan-secret-row ${selectedId === autoId ? 'is-selected' : ''}`}
                    >
                      <input
                        type="checkbox"
                        checked={active}
                        aria-label={`Toggle redaction for ${sec.categoryLabel}`}
                        onChange={() => toggleDetectedSecret(sec)}
                      />
                      <button
                        type="button"
                        className="nishan-secret-select"
                        onClick={() => {
                          if (active) setSelectedId(autoId);
                          else toggleDetectedSecret(sec);
                        }}
                      >
                        <span className="nishan-secret-cat">{sec.categoryLabel}</span>
                        <span className="nishan-secret-mask">{sec.maskedText}</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* 2. Metadata Scrubber */}
          <section className="nishan-side-section nishan-side-meta-section">
            <div className="nishan-side-head">
              <span className="nishan-side-label">Metadata</span>
              <span
                className={`nishan-meta-status ${
                  metaCount > 0 && !willStrip ? 'is-warn' : 'is-clean'
                }`}
              >
                {metaCount > 0 && !willStrip ? (
                  <ShieldAlert size={13} />
                ) : (
                  <ShieldCheck size={13} />
                )}
                <span>{metaCount > 0 ? `${metaCount} found` : 'Clean'}</span>
              </span>
            </div>

            {metadataReport && (
              <span className="nishan-meta-fileinfo">
                {metadataReport.format} ({formatBytes(metadataReport.fileSizeBytes)})
              </span>
            )}

            {metadataReport && metadataReport.entries.length > 0 ? (
              <div className="nishan-meta-list">
                {metadataReport.entries.map((entry, idx) => (
                  <div key={`${entry.key}-${idx}`} className="nishan-meta-row">
                    <span className="nishan-meta-key">{entry.key}</span>
                    <span className="nishan-meta-val">{entry.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="nishan-meta-empty">
                No EXIF, GPS, XMP, or PNG text metadata detected.
              </p>
            )}

            <label className="nishan-meta-toggle">
              <input
                type="checkbox"
                checked={willStrip}
                disabled={redacts.length > 0}
                onChange={(e) => setStripMetadata(e.target.checked)}
              />
              <span>
                {redacts.length > 0
                  ? 'Metadata is stripped automatically on redact'
                  : 'Strip all metadata on Download'}
              </span>
            </label>
          </section>
        </aside>
      </div>

      {toast && (
        <div className="nishan-toast" role="status" aria-live="polite">
          <Check size={14} />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
