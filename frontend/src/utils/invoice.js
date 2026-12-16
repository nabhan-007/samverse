import { getInvoice } from "../api/cart";

export const downloadInvoice = async (orderRef) => {
  const file = await getInvoice(orderRef);
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = `samverse-invoice-${orderRef}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
};
