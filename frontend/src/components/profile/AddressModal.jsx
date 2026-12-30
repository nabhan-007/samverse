import useDialog from "../../utils/useDialog";
import AddressForm from "./AddressForm";

export default function AddressModal({ initial, onClose, onSaved }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={initial ? "Edit address" : "Add address"} className="max-h-[calc(100dvh-2rem)] w-full max-w-[520px] overflow-y-auto overscroll-contain rounded-2xl bg-white p-5 shadow-xl outline-none sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900">
              {initial ? "Edit address" : "Add address"}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Fields marked * are required.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-slate-100 hover:text-slate-800"
            aria-label="Close"
          >
            ✕
          </button>
        </div>

        <AddressForm initial={initial} onSaved={onSaved} onCancel={onClose} />
      </div>
    </div>
  );
}
