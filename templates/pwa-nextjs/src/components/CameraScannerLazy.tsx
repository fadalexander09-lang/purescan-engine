'use client';

import { useEffect, useRef, useState } from 'react';

type Detector = new () => { detect(video: HTMLVideoElement): Promise<{ rawValue: string }[]> };

export default function CameraScannerLazy({
  locale,
  onDetected,
}: {
  locale: 'en' | 'ar';
  onDetected: (value: string) => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const notify = useRef(onDetected);
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    notify.current = onDetected;
  }, [onDetected]);
  useEffect(() => {
    let closed = false;
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    async function start() {
      try {
        const BarcodeDetector = (window as Window & { BarcodeDetector?: Detector }).BarcodeDetector;
        if (!BarcodeDetector) throw new Error();
        const detector = new BarcodeDetector();
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
        if (closed || !video.current) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        async function read() {
          if (closed || !video.current) return;
          try {
            const codes = await detector.detect(video.current);
            if (closed) return;
            const code = codes.find((c) => /^([0-9]{8}|[0-9]{12,14})$/.test(c.rawValue));
            if (code) return notify.current(code.rawValue);
            timer = window.setTimeout(read, 250);
          } catch {
            stop();
            if (!closed) setUnavailable(true);
          }
        }
        void read();
      } catch {
        stop();
        if (!closed) setUnavailable(true);
      }
    }
    void start();
    return () => {
      closed = true;
      window.clearTimeout(timer);
      stop();
    };
  }, []);
  return unavailable ? (
    <p role="status">
      {locale === 'en'
        ? 'Camera scanning unavailable. Enter the barcode instead.'
        : 'المسح غير متاح. أدخل الباركود يدويًا.'}
    </p>
  ) : (
    <video
      ref={video}
      muted
      playsInline
      aria-label={locale === 'en' ? 'Barcode preview' : 'معاينة الباركود'}
    />
  );
}
