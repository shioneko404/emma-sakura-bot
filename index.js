'use strict';

// 桜羽エマ — 伺服器的櫻花樹。
// 每個人每天在伺服器說第一句話，櫻花就多開一點；至少 2 個人來過的日子，樹就長大一天。
// 不比誰最活躍，只看有沒有人被落下。

require('dotenv').config();
// 魔女聊天的共用設定（Gemini 金鑰等）放在另一個檔案，.env 的 WITCH_CHAT_ENV 指向它
if (process.env.WITCH_CHAT_ENV) require('dotenv').config({ path: process.env.WITCH_CHAT_ENV });
const {
  Client,
  GatewayIntentBits,
  PermissionFlagsBits,
  EmbedBuilder,
  AttachmentBuilder,
  SlashCommandBuilder,
  ChannelType,
  InteractionContextType,
  MessageFlags,
} = require('discord.js');
const sakura = require('./lib/sakura');
const { renderTree } = require('./lib/treeArt');
const { getGuildConfig, setGuildConfig } = require('./lib/guildStore');
const { createWitchChat } = require('./lib/witchChat');

const EPHEMERAL = MessageFlags.Ephemeral;
const PINK = 0xf8a5c2;
const REPORT_HOUR = 8; // 每天早上 8 點（台灣時間）發櫻花日記

// 櫻花樹只需要知道「誰說了話」；Message Content 是聊天功能用的（被 @ 或回覆時讀對話），有填 Gemini 金鑰才要求
const chatOn = Boolean(process.env.GEMINI_CHAT_API_KEY);
const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    ...(chatOn ? [GatewayIntentBits.MessageContent] : []),
  ],
});
const chat = createWitchChat(client, { dir: __dirname, names: ['艾瑪', '櫻羽艾瑪'] });

// --- 台詞 ---------------------------------------------------------------------
const BLOOM_LINES = [
  '今天還沒有人來樹下……我會在這裡等大家的。',
  '雖然人還不多，但每一朵花我都有好好數喔。',
  '慢慢熱鬧起來了～還想看到更多人呢！',
  '大家都來了，太好了！',
  '好多人……！樹下熱鬧得像祭典一樣！',
];
const REPORT_LINES = [
  '',
  '雖然人不多，但每一朵花我都有好好數喔。',
  '今天也想看到更多人呢～',
  '大家都來了，太好了！',
  '好多人……！樹下熱鬧得像祭典一樣！',
];

function isNight() {
  const h = sakura.twHour();
  return h >= 19 || h < 6;
}

function progressBar(st) {
  if (!st.next) return '已經是最大的樹了！謝謝大家一直陪著它🌸';
  const cur = sakura.STAGES[st.stage].min;
  const span = st.next.min - cur;
  const done = st.growth - cur;
  const filled = Math.round((done / span) * 10);
  return `${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)}\n再 ${st.next.min - st.growth} 天長成「${st.next.emoji} ${st.next.name}」`;
}

function treeImage(guildId, { day, stage, people, bloom }) {
  // 艾瑪生日（3/5）那天，樹為大家全開
  if (sakura.isEmmaBirthday(sakura.twDay())) {
    people = Math.max(people, 60);
    bloom = 4;
  }
  return new AttachmentBuilder(
    renderTree({ guildId, day, stage, people, bloom, night: isNight() }),
    { name: 'sakura.png' }
  );
}

// --- /sakura 卡片 ---------------------------------------------------------------
function statusCard(guild) {
  const st = sakura.status(guild.id);
  const stage = sakura.STAGES[st.stage];
  const birthday = sakura.isEmmaBirthday(st.day);
  const embed = new EmbedBuilder()
    .setColor(PINK)
    .setTitle(`🌸 ${guild.name} 的櫻花樹`)
    .setDescription(
      birthday
        ? '今天是我的生日！謝謝大家……櫻花樹今天為大家全開了喔🌸'
        : BLOOM_LINES[st.bloom]
    )
    .addFields(
      { name: '樹的樣子', value: `${stage.emoji} ${stage.name}`, inline: true },
      { name: '樹齡', value: `${st.growth} 天`, inline: true },
      { name: '連續開花', value: `${st.streak} 天`, inline: true },
      { name: '今天', value: `${st.people} 人來過（${sakura.BLOOMS[st.bloom]}）`, inline: true },
      { name: '昨天', value: st.yesterday === null ? '—' : `${st.yesterday} 人`, inline: true },
      {
        name: '最多的一天',
        value: st.record.n ? `${st.record.n} 人（${sakura.shortDate(st.record.d)}）` : '—',
        inline: true,
      },
      { name: '下一階段', value: progressBar(st) }
    )
    .setImage('attachment://sakura.png')
    .setFooter({
      text: `每個人每天說第一句話時，櫻花就會多開一點。至少 ${sakura.HEALTHY_MIN} 個人來過的日子，樹才會長大一天。`,
    });
  return { embeds: [embed], files: [treeImage(guild.id, st)] };
}

// --- 櫻花日記（每天早上） ---------------------------------------------------------
function reportChannelId(guildId) {
  return getGuildConfig(guildId).sakuraChannelId || '';
}

async function sendTo(guild, channelId, payload) {
  try {
    const ch = await guild.channels.fetch(channelId);
    if (ch?.isTextBased()) await ch.send(payload);
  } catch {
    /* 頻道不見了或沒權限就算了 */
  }
}

async function postDiary(guild, p) {
  const channelId = reportChannelId(guild.id);
  if (!channelId) return;
  const today = sakura.twDay();
  const birthday = sakura.isEmmaBirthday(today);

  if (p.wilted && !birthday) {
    const embed = new EmbedBuilder()
      .setColor(0xb0a4b8)
      .setTitle(`🍂 艾瑪的櫻花日記｜${sakura.shortDate(p.day)}`)
      .setDescription(
        '櫻花樹這幾天好像有點寂寞……已經三天幾乎沒有人來樹下了。\n有空的話，來說說話好不好？一句「早安」也可以喔。'
      )
      .setImage('attachment://sakura.png');
    return sendTo(guild, channelId, {
      embeds: [embed],
      files: [treeImage(guild.id, { day: today, stage: p.stage, people: 0, bloom: 0 })],
    });
  }
  // 冷清的日子（0～1 人）不發，免得洗版
  if (!p.healthy && !birthday) return;

  const lines = [];
  if (p.n > 0) {
    lines.push(`早安～！昨天有 **${p.n}** 個人來過櫻花樹下，花況是「${sakura.BLOOMS[p.bloom]}」🌸`);
    if (REPORT_LINES[p.bloom]) lines.push(REPORT_LINES[p.bloom]);
  } else {
    lines.push('早安～！');
  }
  if (p.isRecord) lines.push(`🏆 **${p.n}** 個人是這棵樹最熱鬧的一天！`);
  if (p.grew) {
    const s = sakura.STAGES[p.stage];
    lines.push(`🎉 櫻花樹長大了！現在是「${s.emoji} ${s.name}」了～這都是大家的功勞！`);
  }
  if (birthday) lines.push('還有……今天是我的生日！謝謝大家一直陪著櫻花樹，它今天會為大家全開喔🌸');

  const embed = new EmbedBuilder()
    .setColor(PINK)
    .setTitle(`🌸 艾瑪的櫻花日記｜${sakura.shortDate(p.day)}`)
    .setDescription(lines.join('\n'))
    .setImage('attachment://sakura.png')
    .setFooter({ text: `樹齡 ${p.growth} 天　連續開花 ${p.streak} 天　/sakura 隨時看樹` });
  await sendTo(guild, channelId, {
    embeds: [embed],
    files: [
      treeImage(guild.id, {
        day: p.day,
        stage: p.stage,
        people: p.n,
        bloom: birthday ? 4 : p.bloom,
      }),
    ],
  });
}

// 換日結算＋早上發日記。每分鐘跑一次，也會在有人說話時順便結算。
async function tick() {
  const hour = sakura.twHour();
  for (const guild of client.guilds.cache.values()) {
    try {
      sakura.rollover(guild.id);
      if (hour >= REPORT_HOUR) {
        const p = sakura.takePending(guild.id);
        if (p && p.day < sakura.twDay()) await postDiary(guild, p);
      }
    } catch (err) {
      console.error(`櫻花日記失敗（${guild.id}）：`, err);
    }
  }
}

// --- 有人說話 -------------------------------------------------------------------
client.on('messageCreate', async (message) => {
  try {
    if (!message.guild || message.author.bot || message.webhookId || message.system) return;
    chat.handle(message); // 聊天（只在開放的伺服器、被 @ 或被回覆時）
    sakura.rollover(message.guild.id);
    const res = sakura.touch(message.guild.id, message.author.id);
    if (!res.first) return;

    const cfg = getGuildConfig(message.guild.id);
    if (cfg.sakuraReact) message.react('🌸').catch(() => {});
    if (res.newRecord && cfg.sakuraChannelId) {
      await sendTo(message.guild, cfg.sakuraChannelId, {
        content: `哇……！今天來樹下的人已經有 **${res.people}** 個了，破紀錄了！🌸 花吹雪～`,
      });
    }
  } catch (err) {
    console.error('記錄說話的人失敗：', err);
  }
});

// --- 指令 ---------------------------------------------------------------------
const sakuraCommand = new SlashCommandBuilder()
  .setName('sakura')
  .setDescription('看看這個伺服器的櫻花樹')
  .setContexts(InteractionContextType.Guild);

const setupCommand = new SlashCommandBuilder()
  .setName('sakura-setup')
  .setDescription('櫻花樹的設定（需要管理伺服器權限）')
  .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
  .setContexts(InteractionContextType.Guild)
  .addSubcommand((s) =>
    s
      .setName('channel')
      .setDescription('每天早上 8 點的櫻花日記要發在哪個頻道')
      .addChannelOption((o) =>
        o
          .setName('頻道')
          .setDescription('櫻花日記的頻道')
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
          .setRequired(true)
      )
  )
  .addSubcommand((s) =>
    s
      .setName('react')
      .setDescription('每個人每天的第一句話，艾瑪要不要按一朵🌸')
      .addBooleanOption((o) => o.setName('開啟').setDescription('True＝按🌸，False＝不按').setRequired(true))
  )
  .addSubcommand((s) => s.setName('off').setDescription('不再發櫻花日記（樹還是會繼續長）'))
  .addSubcommand((s) => s.setName('status').setDescription('查看櫻花樹的設定'));

async function registerCommands() {
  const body = [sakuraCommand.toJSON(), setupCommand.toJSON()];
  try {
    await client.application.commands.set(body);
    console.log(`已註冊斜線指令：${body.map((c) => `/${c.name}`).join(' ')}`);
  } catch (err) {
    console.error('註冊指令失敗：', err.message);
  }
}

function canManageGuild(member) {
  const p = member?.permissions;
  return Boolean(p && (p.has(PermissionFlagsBits.ManageGuild) || p.has(PermissionFlagsBits.Administrator)));
}

async function handleSetup(interaction) {
  if (!canManageGuild(interaction.member)) {
    return interaction.reply({ content: '啊，這個要有「管理伺服器」權限才能設定喔～', flags: EPHEMERAL });
  }
  const guild = interaction.guild;
  const sub = interaction.options.getSubcommand();
  const me = guild.members.me;

  if (sub === 'channel') {
    const channel = interaction.options.getChannel('頻道', true);
    const perms = channel.permissionsFor(me);
    const need = [
      [PermissionFlagsBits.ViewChannel, '檢視頻道'],
      [PermissionFlagsBits.SendMessages, '發送訊息'],
      [PermissionFlagsBits.EmbedLinks, '嵌入連結'],
      [PermissionFlagsBits.AttachFiles, '附加檔案'],
    ];
    const missing = need.filter(([f]) => !perms?.has(f)).map(([, n]) => n);
    if (missing.length) {
      return interaction.reply({
        content: `嗚……我在 ${channel} 沒有「${missing.join('、')}」的權限，發不了日記。可以幫我調整一下嗎？`,
        flags: EPHEMERAL,
      });
    }
    setGuildConfig(guild.id, { sakuraChannelId: channel.id });
    return interaction.reply({
      content: `好～！之後每天早上 ${REPORT_HOUR} 點，我會在 ${channel} 發櫻花日記🌸`,
      flags: EPHEMERAL,
    });
  }

  if (sub === 'react') {
    const on = interaction.options.getBoolean('開啟', true);
    setGuildConfig(guild.id, { sakuraReact: on });
    const canReact = me.permissions.has(PermissionFlagsBits.AddReactions);
    return interaction.reply({
      content: on
        ? `好！每個人每天的第一句話，我都會按一朵🌸，讓大家知道自己有被算到～${canReact ? '' : '\n（不過我還沒有「新增反應」權限，要先幫我開喔）'}`
        : '好的，之後我就默默數花，不按🌸了。',
      flags: EPHEMERAL,
    });
  }

  if (sub === 'off') {
    setGuildConfig(guild.id, { sakuraChannelId: '' });
    return interaction.reply({
      content: '好的……之後不發櫻花日記了。樹還是會繼續長，想看的時候用 `/sakura` 喔。',
      flags: EPHEMERAL,
    });
  }

  if (sub === 'status') {
    const cfg = getGuildConfig(guild.id);
    const st = sakura.status(guild.id);
    const stage = sakura.STAGES[st.stage];
    return interaction.reply({
      content:
        `櫻花日記：${cfg.sakuraChannelId ? `<#${cfg.sakuraChannelId}>（每天早上 ${REPORT_HOUR} 點）` : '沒有發（用 `/sakura-setup channel` 設定）'}\n` +
        `第一句話按🌸：${cfg.sakuraReact ? '開啟' : '關閉'}\n` +
        `目前的樹：${stage.emoji} ${stage.name}（樹齡 ${st.growth} 天）`,
      flags: EPHEMERAL,
    });
  }
}

client.on('interactionCreate', async (interaction) => {
  try {
    if (!interaction.inGuild()) return;
    if (!interaction.isChatInputCommand()) return;

    if (interaction.commandName === 'sakura') {
      await interaction.deferReply();
      sakura.rollover(interaction.guildId);
      return interaction.editReply(statusCard(interaction.guild));
    }
    if (interaction.commandName === 'sakura-setup') return handleSetup(interaction);
  } catch (err) {
    console.error('互動處理失敗：', err);
    const msg = { content: '嗚……出了點問題，可以再試一次嗎？', flags: EPHEMERAL };
    if (interaction.deferred || interaction.replied) interaction.followUp(msg).catch(() => {});
    else if (interaction.isRepliable()) interaction.reply(msg).catch(() => {});
  }
});

client.once('clientReady', async () => {
  console.log(`桜羽エマ 已登入：${client.user.tag}`);
  await registerCommands();
  setInterval(() => tick().catch((e) => console.error('tick 失敗：', e)), 60_000);
  tick().catch((e) => console.error('tick 失敗：', e));
});

for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, () => {
    try {
      sakura.flush();
    } finally {
      process.exit(0);
    }
  });
}
client.on('error', (err) => console.error('Discord client 錯誤：', err));
process.on('unhandledRejection', (err) => console.error('未處理的 Promise 錯誤：', err));

client.login(process.env.DISCORD_TOKEN);
