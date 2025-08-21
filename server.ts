import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import bot from './bot.js';
import { supa } from './db.js';
import { chapaInitialize, chapaVerify } from './chapa.js';

const app = express();
app.use(express.json());
const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Serve Mini App pages
app.get('/webapp/checkout', async (req, res) => {
  // You can read Telegram WebApp initData from window.Telegram.WebApp.initData in the page,
  // so just serve static HTML here:
  res.sendFile(path.join(__dirname, 'webapp', 'checkout.html'));
});

app.get('/webapp/thanks', (req, res) => {
  // This page runs JS to send data back to bot after Chapa redirects here.
  res.sendFile(path.join(__dirname, 'webapp', 'thanks.html'));
});

// Create a payment session (called from checkout WebApp via fetch)
app.post('/api/pay', async (req, res) => {
  const { order_id, email } = req.body;
  const { data: order } = await supa.from('orders').select('*').eq('id', order_id).single();
  if (!order) return res.status(404).json({ error: 'Order not found' });

  const tx_ref = `kidstore-${order.id}-${Date.now()}`;
  await supa.from('payments').insert({ order_id, tx_ref });

  const init = await chapaInitialize({
    amount: String(order.total_etb),
    email: email || 'customer@example.com',
    tx_ref,
    return_url: `${process.env.APP_URL}/webapp/thanks?tx_ref=${encodeURIComponent(tx_ref)}`,
    callback_url: process.env.CHAPA_CALLBACK_URL!
  });
  return res.json(init); // contains data.checkout_url
});

// Chapa webhook (set in dashboard). Verify and update order.
app.post('/webhooks/chapa', async (req, res) => {
  const event = req.body;
  // (Optionally verify webhook signature per Chapa docs)
  const tx_ref = event?.data?.tx_ref;
  if (!tx_ref) return res.sendStatus(200);

  const verify = await chapaVerify(tx_ref);
  const status = verify?.data?.status === 'success' ? 'success' : 'failed';

  const { data: pay } = await supa.from('payments').update({
    status, chapa_tx_id: verify?.data?.tx_id, raw: verify
  }).eq('tx_ref', tx_ref).select('order_id').single();

  if (status === 'success' && pay?.order_id) {
    await supa.from('orders').update({ status: 'paid', updated_at: new Date().toISOString() }).eq('id', pay.order_id);
  }
  res.sendStatus(200);
});

// Telegram webhook
app.post(`/bot${process.env.BOT_TOKEN}`, (req, res) => {
  (bot as any).handleUpdate(req.body, res);
});

app.get('/', (_, res) => res.send('OK'));

const port = process.env.PORT || 8080;
app.listen(port, async () => {
  console.log('Listening on', port);
});
