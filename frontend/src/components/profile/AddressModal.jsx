import useDialog from "../../utils/useDialog";
import AddressForm from "./AddressForm";

export default function AddressModal({ initial, onClose, onSaved }) {
  const ref = useDialog(onClose);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/50 p-4 sm:items-center">
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={initial ? "Edit address" : "Add address"} className="w-full max-w-[520px] rounded-2xl bg-white p-5 shadow-xl outline-none sm:p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-bold text-slate-900">
            {initial ? "Edit address" : "Add address"}
          </h2>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700"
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
