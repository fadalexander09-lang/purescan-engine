'use client';

/**
 * Lazy-loaded camera barcode / label capture stub (`bundle-dynamic-imports`).
 * Plug in `html5-qrcode`, `@zxing/browser`, or native BarcodeDetector API here
 * without inflating the initial PWA bundle.
 */
interface CameraScannerLazyProps {
  locale: 'en' | 'ar';
  onDetected: (barcode: string) => void;
  onClose: () => void;
}

export default function CameraScannerLazy({
  locale,
  onDetected,
  onClose,
}: CameraScannerLazyProps) {
  return (
    <div className="rounded-2xl border border-zinc-800 bg-zinc-900 p-5 text-start">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-base font-semibold text-zinc-100">
          {locale === 'en' ? 'Camera Barcode Scanner' : 'ماسح الباركود بالكاميرا'}
        </h3>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg px-3 py-1 text-xs text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
        >
          {locale === 'en' ? 'Close' : 'إغلاق'}
        </button>
      </div>
      <p className="mt-2 text-sm text-zinc-400">
        {locale === 'en'
          ? 'Connect BarcodeDetector API or @zxing/browser here. Use the demo button below to simulate a scan.'
          : 'اربط واجهة BarcodeDetector أو @zxing/browser هنا. استخدم الزر أدناه لمحاكاة مسح باركود.'}
      </p>
      <button
        type="button"
        onClick={() => onDetected('3017620422003')}
        className="mt-4 rounded-xl bg-emerald-500 px-4 py-2 text-sm font-medium text-zinc-950 hover:bg-emerald-400"
      >
        {locale === 'en' ? 'Simulate Barcode (3017620422003)' : 'محاكاة باركود (3017620422003)'}
      </button>
    </div>
  );
}
