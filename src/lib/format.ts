const rupiah = new Intl.NumberFormat("id-ID", {
  style: "currency",
  currency: "IDR",
  maximumFractionDigits: 0,
});

// 197000 -> "Rp 197.000"
export function formatRupiah(amount: number): string {
  return rupiah.format(amount);
}

// Today's date as YYYY-MM-DD in Jakarta time (not the server's timezone).
export function todayJakarta(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
}
