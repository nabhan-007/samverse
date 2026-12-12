let push = null;

// Called by ToastHost on mount, so toast() can be fired from any module
// without a hook or context.
export const setToastListener = (fn) => {
  push = fn;
};

export const toast = (message) =>
  push?.({ id: `${Date.now()}-${Math.random()}`, message });
