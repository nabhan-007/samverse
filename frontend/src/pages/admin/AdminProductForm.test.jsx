import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

const adminApi = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
const cropImage = vi.hoisted(() => ({ getCroppedBlob: vi.fn() }));

vi.mock("../../api/admin", () => ({ default: adminApi, clearAdmin: vi.fn() }));
vi.mock("../../components/admin/AdminShell", () => ({
  default: ({ children, title }) => (
    <div>
      <h1>{title}</h1>
      {children}
    </div>
  ),
}));
vi.mock("react-easy-crop", async () => {
  const React = await import("react");
  return {
    default: ({ onCropComplete }) =>
      React.createElement(
        "button",
        {
          type: "button",
          onClick: () => onCropComplete(null, { width: 100, height: 100, x: 0, y: 0 }),
        },
        "Mock crop",
      ),
  };
});
vi.mock("../../utils/cropImage", () => cropImage);

import AdminProductForm from "./AdminProductForm";

const product = {
  _id: "p1",
  name: "Galaxy S",
  slug: "galaxy-s",
  brand: "Samsung",
  description: "A phone",
  mrp: 1000,
  price: 900,
  stock: 5,
  category: "c1",
  homePlacement: "none",
  codEligible: true,
  images: [
    { url: "/a.jpg", publicId: "img1" },
    { url: "/b.jpg", publicId: "img2" },
    { url: "/c.jpg", publicId: "img3" },
  ],
  variants: [
    {
      _id: "v1",
      attributes: { storage: "128GB", colour: "Black", colourHex: "#000000" },
      mrp: 1000,
      price: 900,
      stock: 5,
      images: [],
    },
  ],
  specs: {},
  highlights: [],
};

const categoriesResponse = {
  data: { categories: [{ _id: "c1", name: "Phones", status: "active" }] },
};

const renderPage = (path = "/admin/products/p1") =>
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin/products/new" element={<AdminProductForm />} />
        <Route path="/admin/products/:id" element={<AdminProductForm />} />
        <Route path="/admin/products" element={<p>products marker</p>} />
      </Routes>
    </MemoryRouter>,
  );

beforeEach(() => {
  vi.clearAllMocks();
  cropImage.getCroppedBlob.mockResolvedValue(new Blob(["x"], { type: "image/jpeg" }));
  let objectUrls = 0;
  URL.createObjectURL = vi.fn(() => `blob:mock-${(objectUrls += 1)}`);
  URL.revokeObjectURL = vi.fn();
  adminApi.get.mockImplementation((url) => {
    if (url === "/admin/categories") return Promise.resolve(categoriesResponse);
    if (url === "/admin/products/p1") {
      return Promise.resolve({ data: { product } });
    }
    return Promise.reject(new Error(`Unexpected GET ${url}`));
  });
});

describe("AdminProductForm", () => {
  it("reports a product saved after the option patch fails and retries only the options", async () => {
    let variantCalls = 0;
    adminApi.patch.mockImplementation((url) => {
      if (url === "/admin/products/p1") {
        return Promise.resolve({ data: { product: { _id: "p1" } } });
      }
      if (url === "/admin/products/p1/variants") {
        variantCalls += 1;
        if (variantCalls === 1) {
          return Promise.reject({
            response: { status: 500, data: { message: "Variants boom" } },
          });
        }
        return Promise.resolve({
          data: { variants: [{ _id: "v1", attributes: { storage: "128GB", colour: "Black" } }] },
        });
      }
      return Promise.reject(new Error(`Unexpected PATCH ${url}`));
    });
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Save product" }));

    expect(
      await screen.findByText(/Product saved .* options\/images failed: Variants boom/),
    ).toBeInTheDocument();
    expect(screen.queryByText("products marker")).toBeNull();
    expect(adminApi.patch.mock.calls.filter(([url]) => url === "/admin/products/p1")).toHaveLength(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry options" }));

    expect(await screen.findByText("products marker")).toBeInTheDocument();
    await waitFor(() => expect(variantCalls).toBe(2));
    expect(adminApi.patch.mock.calls.filter(([url]) => url === "/admin/products/p1")).toHaveLength(1);
    expect(adminApi.post).not.toHaveBeenCalled();
  });

  it("retries only the options after a create fails during the options patch", async () => {
    let variantCalls = 0;
    adminApi.post.mockResolvedValue({ data: { product: { _id: "new1" } } });
    adminApi.patch.mockImplementation((url) => {
      if (url === "/admin/products/new1/variants") {
        variantCalls += 1;
        if (variantCalls === 1) {
          return Promise.reject({
            response: { status: 500, data: { message: "Options down" } },
          });
        }
        return Promise.resolve({
          data: { variants: [{ _id: "v9", attributes: { storage: "", colour: "" } }] },
        });
      }
      return Promise.reject(new Error(`Unexpected PATCH ${url}`));
    });
    renderPage("/admin/products/new");

    fireEvent.change(await screen.findByLabelText("Name"), { target: { value: "New Phone" } });
    fireEvent.click(screen.getByRole("button", { name: "Choose category" }));
    fireEvent.click(await screen.findByRole("button", { name: "Phones" }));
    fireEvent.change(screen.getByRole("spinbutton", { name: "MRP" }), { target: { value: "1200" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Option 1 MRP" }), { target: { value: "1200" } });
    fireEvent.change(screen.getByLabelText("Selling price"), { target: { value: "1100" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Option 1 Price" }), { target: { value: "1100" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Stock" }), { target: { value: "5" } });
    fireEvent.change(screen.getByRole("spinbutton", { name: "Option 1 Stock" }), { target: { value: "5" } });

    const imageInputs = screen.getAllByLabelText("Add images");
    const fileInput = imageInputs[imageInputs.length - 1];
    const files = [1, 2, 3].map(
      (n) => new File(["x"], `img${n}.jpg`, { type: "image/jpeg" }),
    );
    fireEvent.change(fileInput, { target: { files } });
    for (let i = 0; i < 3; i += 1) {
      fireEvent.click(await screen.findByRole("button", { name: "Mock crop" }));
      fireEvent.click(screen.getByRole("button", { name: "Apply crop" }));
      await waitFor(() =>
        expect(screen.getAllByRole("button", { name: "Remove image" })).toHaveLength(i + 1),
      );
    }

    fireEvent.click(screen.getByRole("button", { name: "Save product" }));

    expect(
      await screen.findByText(/Product saved .* options\/images failed: Options down/),
    ).toBeInTheDocument();
    expect(adminApi.post).toHaveBeenCalledTimes(1);
    expect(adminApi.post).toHaveBeenCalledWith("/admin/products", expect.any(FormData));
    expect(screen.queryByText("products marker")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Retry options" }));

    expect(await screen.findByText("products marker")).toBeInTheDocument();
    expect(adminApi.post).toHaveBeenCalledTimes(1);
    expect(adminApi.patch).toHaveBeenCalledTimes(2);
    expect(adminApi.patch).toHaveBeenLastCalledWith(
      "/admin/products/new1/variants",
      expect.any(Object),
    );
  });

  it("retries only failed option image uploads and locks option rows while resumable", async () => {
    const variants = [
      { _id: "v1", attributes: { storage: "128GB", colour: "Black" } },
      { _id: "v2", attributes: { storage: "256GB", colour: "" } },
      { _id: "v3", attributes: { storage: "512GB", colour: "" } },
    ];
    adminApi.patch.mockImplementation((url) => {
      if (url === "/admin/products/p1") {
        return Promise.resolve({ data: { product: { _id: "p1" } } });
      }
      if (url === "/admin/products/p1/variants") {
        return Promise.resolve({ data: { variants } });
      }
      return Promise.reject(new Error(`Unexpected PATCH ${url}`));
    });
    let row3Uploads = 0;
    adminApi.post.mockImplementation((url) => {
      if (url === "/admin/products/p1/variants/v2/images") {
        return Promise.resolve({ data: {} });
      }
      if (url === "/admin/products/p1/variants/v3/images") {
        row3Uploads += 1;
        if (row3Uploads === 1) {
          return Promise.reject({
            response: { status: 500, data: { message: "Upload boom" } },
          });
        }
        return Promise.resolve({ data: {} });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });
    renderPage();

    await screen.findByLabelText("Name");
    fireEvent.click(screen.getByRole("button", { name: "+ Add option" }));
    fireEvent.click(screen.getByRole("button", { name: "+ Add option" }));
    const row2 = await screen.findByRole("group", { name: "Option 2" });
    const row3 = screen.getByRole("group", { name: "Option 3" });
    fireEvent.change(within(row2).getByRole("textbox", { name: "Option 2 Storage" }), {
      target: { value: "256GB" },
    });
    fireEvent.change(within(row3).getByRole("textbox", { name: "Option 3 Storage" }), {
      target: { value: "512GB" },
    });
    fireEvent.change(within(row2).getByLabelText("Add images"), {
      target: { files: [new File(["x"], "two.jpg", { type: "image/jpeg" })] },
    });
    fireEvent.change(within(row3).getByLabelText("Add images"), {
      target: { files: [new File(["x"], "three.jpg", { type: "image/jpeg" })] },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save product" }));

    expect(
      await screen.findByText(/Product saved .* options\/images failed: Upload boom/),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Option 2 Storage" })).toBeDisabled();
    expect(screen.getByRole("textbox", { name: "Option 3 Storage" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "+ Add option" })).toBeDisabled();
    expect(adminApi.post).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole("button", { name: "Retry options" }));

    expect(await screen.findByText("products marker")).toBeInTheDocument();
    expect(adminApi.patch.mock.calls.filter(([url]) => url === "/admin/products/p1")).toHaveLength(1);
    expect(
      adminApi.patch.mock.calls.filter(([url]) => url === "/admin/products/p1/variants"),
    ).toHaveLength(1);
    expect(
      adminApi.post.mock.calls.filter(([url]) => url === "/admin/products/p1/variants/v2/images"),
    ).toHaveLength(1);
    expect(row3Uploads).toBe(2);
    await waitFor(() => expect(adminApi.post).toHaveBeenCalledTimes(3));
  });

  it("links the category picker to its validation error", async () => {
    renderPage("/admin/products/new");

    fireEvent.click(await screen.findByRole("button", { name: "Save product" }));

    const error = await screen.findByText("Choose a category");
    expect(error).toHaveAttribute("id", "category-error");
    const picker = screen.getByRole("button", { name: "Choose category" });
    expect(picker).toHaveAttribute("aria-invalid", "true");
    expect(picker).toHaveAttribute("aria-describedby", "category-error");

    fireEvent.click(picker);
    const search = await screen.findByPlaceholderText("Search categories");
    expect(search).toHaveAttribute("aria-invalid", "true");
    expect(search).toHaveAttribute("aria-describedby", "category-error");
  });

  it("mirrors the base price and stock from the options when there are several", async () => {
    renderPage();
    await screen.findByLabelText("Name");
    fireEvent.click(screen.getByRole("button", { name: "+ Add option" }));
    const row2 = await screen.findByRole("group", { name: "Option 2" });
    fireEvent.change(within(row2).getByRole("spinbutton", { name: "Option 2 MRP" }), {
      target: { value: "1200" },
    });
    fireEvent.change(within(row2).getByRole("spinbutton", { name: "Option 2 Price" }), {
      target: { value: "1100" },
    });
    fireEvent.change(within(row2).getByRole("spinbutton", { name: "Option 2 Stock" }), {
      target: { value: "3" },
    });

    const mrp = screen.getByLabelText("MRP (from options)");
    const price = screen.getByLabelText("Selling price (from options)");
    const stock = screen.getByLabelText("Stock (from options)");
    expect(mrp).toBeDisabled();
    expect(mrp).toHaveValue("1000");
    expect(price).toHaveValue("900");
    expect(stock).toHaveValue("8");
  });

  it("blocks saving when an option has a price but no stock", async () => {
    renderPage();
    await screen.findByLabelText("Name");
    fireEvent.change(screen.getByRole("spinbutton", { name: "Option 1 Stock" }), {
      target: { value: "" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save product" }));

    expect(await screen.findByText("Enter stock for every option")).toBeInTheDocument();
    expect(adminApi.patch).not.toHaveBeenCalled();
  });

  it("saves an option that has fewer than three images", async () => {
    adminApi.get.mockImplementation((url) => {
      if (url === "/admin/categories") return Promise.resolve(categoriesResponse);
      if (url === "/admin/products/p1") {
        return Promise.resolve({
          data: {
            product: {
              ...product,
              variants: [{ ...product.variants[0], images: [product.images[0]] }],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
    adminApi.patch.mockImplementation((url) => {
      if (url === "/admin/products/p1") {
        return Promise.resolve({ data: { product: { _id: "p1" } } });
      }
      if (url === "/admin/products/p1/variants") {
        return Promise.resolve({
          data: { variants: [{ _id: "v1", attributes: { storage: "128GB", colour: "Black" } }] },
        });
      }
      return Promise.reject(new Error(`Unexpected PATCH ${url}`));
    });
    renderPage();
    await screen.findByLabelText("Name");

    fireEvent.click(screen.getByRole("button", { name: "Save product" }));

    expect(await screen.findByText("products marker")).toBeInTheDocument();
    expect(
      adminApi.patch.mock.calls.filter(([url]) => url === "/admin/products/p1/variants"),
    ).toHaveLength(1);
  });

  it("gives every option row a named group and unique field labels", async () => {
    renderPage();

    const first = await screen.findByRole("group", { name: "Option 1" });
    expect(first).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Option 1 Storage" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Option 1 Colour" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Option 1 MRP" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Option 1 Price" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Option 1 Stock" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "+ Add option" }));
    expect(await screen.findByRole("group", { name: "Option 2" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Option 2 Storage" })).toBeInTheDocument();
    expect(screen.getByRole("spinbutton", { name: "Option 2 MRP" })).toBeInTheDocument();

    const moveLeft = screen.getAllByRole("button", { name: "Move left" })[0];
    expect(moveLeft).toHaveClass("min-h-6", "min-w-6");
  });
});
