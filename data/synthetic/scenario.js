// All labels, amounts, dates and IDs are invented for the portfolio demo.
const customers = [
  ["DEMO-101", "Mavi Çizgi Kırtasiye", "Kırtasiye"],
  ["DEMO-102", "Ada Feneri Ofis", "Ofis tedariki"],
  ["DEMO-103", "Yedi Renk Atölye", "Sanat ve hobi"],
  ["DEMO-104", "Kâğıt Köprüsü", "Kırtasiye"],
  ["DEMO-105", "Çınar Kalem Evi", "Kırtasiye"],
  ["DEMO-106", "Pusula Raf Market", "Perakende"],
  ["DEMO-107", "Günışığı Ofis Deposu", "Ofis tedariki"],
  ["DEMO-108", "Kuzey Nokta Kırtasiye", "Kırtasiye"],
];

const products = [
  "Yelken A5 Çizgili Defter",
  "Kırlangıç Uçlu Kalem Seti",
  "Kıyı Renkli Dosya Seti",
  "Yakamoz İşaretleme Kalemi",
];

const registrationCodes = new Set([
  "DEMO-101", "DEMO-102", "DEMO-104", "DEMO-107", "DEMO-108",
]);

const sales = [
  // Customer, order document, date, channel, product index, net TRY
  ["DEMO-101", "D001", "2025-01-08", "B2B", 0, 10600],
  ["DEMO-101", "D001", "2025-01-08", "B2B", 3, 3400],
  ["DEMO-102", "D002", "2025-01-12", "Direct", 2, 11500],
  ["DEMO-103", "D003", "2025-01-21", "Direct", 1, 7800],
  ["DEMO-104", "D004", "2025-01-23", "B2B", 3, 9600],
  ["DEMO-105", "D005", "2025-02-05", "Direct", 0, 8400],
  ["DEMO-104", "D006", "2025-02-10", "B2B", 1, 11100],
  ["DEMO-102", "D007", "2025-02-16", "Direct", 2, 12300],
  ["DEMO-107", "D008", "2025-02-22", "B2B", 2, 6900],
  ["DEMO-101", "D009", "2025-03-04", "B2B", 0, 12300],
  ["DEMO-103", "D010", "2025-03-16", "Direct", 3, 18900],
  ["DEMO-104", "D011", "2025-03-21", "Direct", 2, 14300],
  ["DEMO-105", "D012", "2025-03-26", "Direct", 0, 10200],
  ["DEMO-101", "D013", "2025-04-03", "B2B", 1, 19200],
  ["DEMO-102", "D014", "2025-04-13", "Direct", 3, 19900],
  ["DEMO-106", "D015", "2025-04-18", "B2B", 2, 12100],
  ["DEMO-107", "D016", "2025-04-24", "B2B", 0, 15300],
  ["DEMO-103", "D017", "2025-05-06", "Direct", 1, 12400],
  ["DEMO-101", "D018", "2025-05-11", "B2B", 0, 17400],
  ["DEMO-104", "D019", "2025-05-21", "Direct", 2, 12500],
  ["DEMO-106", "D020", "2025-05-25", "B2B", 3, 13700],
  ["DEMO-102", "D021", "2025-06-04", "Direct", 2, 21200],
  ["DEMO-107", "D022", "2025-06-07", "B2B", 1, 14400],
  ["DEMO-104", "D023", "2025-06-14", "Direct", 2, 8300],
  ["DEMO-103", "D024", "2025-06-19", "Direct", 3, 4900],
  ["DEMO-101", "D025", "2025-06-24", "B2B", 0, 17600],
].map(([code, order, date, channel, product, net]) => ({ code, order, date, channel, product, net }));
