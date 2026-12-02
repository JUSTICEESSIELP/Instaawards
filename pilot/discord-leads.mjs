const discord = "https://discord.com/api/v10";
const snowflake = /^[0-9]{17,20}$/;
const error = (status, message) => ({ status, error: message });

export function normalizeDiscordUsername(value) {
  if (typeof value !== "string" || value.length > 64) return null;
  const username = value.trim().replace(/^@/, "").toLowerCase();
  return /^[a-z0-9_.]{2,32}$/.test(username) && !username.includes("..") ? username : null;
}

export async function findLeadDiscordAccount(env, value, upstream) {
  const username = normalizeDiscordUsername(value);
  if (!username) return error(400, "Enter a Discord username like @chapter_lead.");
  const token = env.DISCORD_BOT_TOKEN?.trim();
  if (!token) return error(503, "Connect the Instawards Discord bot before adding leads by username.");
  const lookup = async path => {
    const response = await upstream(discord + path, {
      headers: { Authorization: "Bot " + token }, redirect: "error", signal: AbortSignal.timeout(6500),
    });
    if (response.status === 429) return error(429, "Discord is limiting lookups. Try again shortly.");
    if (!response.ok) return error(503, "The Instawards bot could not search its Discord server.");
    const list = await response.json();
    return Array.isArray(list) ? { list } : error(503, "Discord returned an unexpected lookup result.");
  };

  let guild = env.DISCORD_PILOT_GUILD_ID;
  try {
    if (!guild) {
      const servers = await lookup("/users/@me/guilds?limit=2");
      if (servers.error) return servers;
      if (!servers.list.length) return error(503, "Add the Instawards bot to the Discord server your chapter leads share.");
      if (servers.list.length > 1) return error(503, "Set the pilot Discord server before adding leads by username.");
      guild = servers.list[0]?.id;
    }
    if (typeof guild !== "string" || !snowflake.test(guild)) return error(503, "Check the pilot Discord server configuration.");
    const matches = await lookup(`/guilds/${guild}/members/search?` + new URLSearchParams({ query: username, limit: "100" }));
    if (matches.error) return matches;
    const users = matches.list.map(member => member?.user).filter(user =>
      user?.username === username && !user.bot && typeof user.id === "string" && snowflake.test(user.id));
    if (users.length !== 1) return error(404, `@${username} was not found in the pilot Discord server. Check their username and server membership.`);
    return { id: users[0].id, username };
  } catch {
    return error(503, "Discord username lookup could not complete. Try again.");
  }
}
