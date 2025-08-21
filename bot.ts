import { Telegraf, Markup } from 'telegraf';
import { supa } from './db.js';

export const bot = new Telegraf(process.env.BOT_TOKEN!);

const CHANNEL = process.env.CHANNEL_USERNAME; // e.g. @kidstore
async function isMember(ctx: any) {
  // For channels, your bot should be an admin for reliable results.
  try {
    const m = await ctx.telegram.getChatMember(CHANNEL!, ctx.from.id);
    return ['member','administrator','creator'].includes(m.status);
  } catch { return false; }
}

bot.start(async (ctx) => {
  await upsertUser(ctx);
  const ok = await isMember(ctx);
  if (!ok) return ctx.reply('Please join our channel first to shop: ' + CHANNEL);
  return ctx.reply('Welcome to Kid Store! Use /shop to browse 👗👶');
});

bot.command('shop', async (ctx) => {
  const { data: products } = await supa.from('products').select('*').eq('is_active', true).limit(10);
  if (!products?.length) return ctx.reply('No products yet.');
  for (const p of products) {
    const caption = `*${p.title}* — ETB ${p.price_etb}\n${p.description ?? ''}`;
    const row = Markup.inlineKeyboard([
      Markup.button.callback('➕ Add to cart', `add:${p.id}`)
    ]);
    await ctx.replyWithPhoto(p.photo_url ?? undefined, { caption, parse_mode: 'Markdown', ...row });
  }
  await ctx.reply('Open your cart: /cart');
});

bot.action(/^add:(.+)$/, async (ctx) => {
  await ctx.answerCbQuery('Added!');
  const pid = ctx.match[1];
  const uid = ctx.from.id;
  let { data: carts } = await supa.from('carts').select('id').eq('telegram_id', uid).limit(1);
  const cart_id = carts?.[0]?.id || (await supa.from('carts').insert({ telegram_id: uid }).select('id').single()).data!.id;
  // upsert item
  const existing = await supa.from('cart_items').select('*').eq('cart_id', cart_id).eq('product_id', pid).maybeSingle();
  if (existing.data) {
    await supa.from('cart_items').update({ qty: existing.data.qty + 1 }).eq('id', existing.data.id);
  } else {
    await supa.from('cart_items').insert({ cart_id, product_id: pid, qty: 1 });
  }
});

bot.command('cart', async (ctx) => {
  const uid = ctx.from.id;
  const { data: cart } = await supa.rpc('get_or_create_cart', { p_telegram_id: uid }).single().catch(()=>({data:null}));
  if (!cart) return ctx.reply('Your cart is empty. Use /shop');
  const { data: items } = await supa.from('cart_items')
    .select('qty, products(title, price_etb)').eq('cart_id', cart.id);
  if (!items?.length) return ctx.reply('Your cart is empty. Use /shop');

  const total = items.reduce((s:any, it:any)=> s + Number(it.products.price_etb) * it.qty, 0);
  const text = items.map((it:any)=> `• ${it.products.title} ×${it.qty} = ETB ${Number(it.products.price_etb)*it.qty}`).join('\n') + `\n\nTotal: *ETB ${total}*`;
  // WebApp button to open checkout
  const keyboard = { reply_markup: { keyboard: [[{ text: 'Checkout ✅', web_app: { url: `${process.env.APP_URL}/webapp/checkout?uid=${uid}` } }]], resize_keyboard: true, one_time_keyboard: true } };
  return ctx.replyWithMarkdown(text + '\n\nTap *Checkout ✅* to pay.', keyboard);
});

// Receive data back from WebApp after payment (sendData)
bot.on('message', async (ctx) => {
  const wad = (ctx.message as any).web_app_data;
  if (!wad) return;
  const [tag, tx_ref] = String(wad.data ?? '').split(':');
  if (tag !== 'payment_done') return;
  await ctx.reply('Thanks! Confirming your payment...');
  // server will have verified; optional double-check or show status page
});

async function upsertUser(ctx:any) {
  await supa.from('users').upsert({
    telegram_id: ctx.from.id,
    username: ctx.from.username,
    first_name: ctx.from.first_name,
    last_name: ctx.from.last_name
  });
}

export default bot;
