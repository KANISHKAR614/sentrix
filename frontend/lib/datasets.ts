// The public Kaggle datasets SENTRIX actually uses (README §2 and §8e). Nothing else is listed.
import type { TKey } from "@/lib/i18n";

export const DATASETS: { name: string; url: string; licence: string; useKey: TKey }[] = [
  { name: "SMS Spam Collection Dataset", url: "https://www.kaggle.com/datasets/uciml/sms-spam-collection-dataset", licence: "", useKey: "ds_use_sms" },
  { name: "Phishing and Ham Emails", url: "https://www.kaggle.com/datasets/mohamedouledhamed/phishing-and-ham-emails", licence: "", useKey: "ds_use_email" },
  { name: "Phishing URL Dataset with Extracted Features", url: "https://www.kaggle.com/datasets/victusadi/phishing-urls-dataset-with-extracted-features", licence: "", useKey: "ds_use_url" },
  { name: "Myntra Products Dataset", url: "https://www.kaggle.com/datasets/ronakbokaria/myntra-products-dataset", licence: "CC0", useKey: "ds_use_price" },
  { name: "Amazon India Products 2023", url: "https://www.kaggle.com/datasets/asaniczka/amazon-india-products-2023-1-5m-products", licence: "ODC-By", useKey: "ds_use_price" },
  { name: "Flipkart Shoes Dataset", url: "https://www.kaggle.com/datasets/maheswarmahapatra/flipkart-shoes-dataset", licence: "MIT", useKey: "ds_use_price" },
];
