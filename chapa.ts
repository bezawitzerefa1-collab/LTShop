import axios from 'axios';

const CHAPA_API = 'https://api.chapa.co/v1';

export async function chapaInitialize(opts: {
  amount: string; currency?: string; email: string; first_name?: string;
  last_name?: string; tx_ref: string; return_url: string; callback_url: string;
}) {
  const res = await axios.post(
    `${CHAPA_API}/transaction/initialize`,
    { currency: 'ETB', ...opts },
    { headers: { Authorization: `Bearer ${process.env.CHAPA_SECRET_KEY}` } }
  );
  return res.data; // contains data.checkout_url
}

export async function chapaVerify(tx_ref: string) {
  const res = await axios.get(
    `${CHAPA_API}/transaction/verify/${encodeURIComponent(tx_ref)}`,
    { headers: { Authorization: `Bearer ${process.env.CHAPA_SECRET_KEY}` } }
  );
  return res.data;
}
