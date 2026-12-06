'use strict';
'require baseclass';

var CATEGORIES = [
	['all', 'Все'],
	['installed', 'Подключённые'],
	['games', 'Игры'],
	['media', 'Видео и музыка'],
	['social', 'Соцсети'],
	['ai_dev', 'ИИ и разработка'],
	['ru_bypass', 'РФ и обход'],
	['ads', 'Реклама'],
	['geoip', 'GeoIP']
];

var MC = 'https://raw.githubusercontent.com/MetaCubeX/meta-rules-dat/sing/geo/';
var FK = 'https://github.com/ushan0v/forkop-lists/releases/latest/download/';

var CATALOG = [
	{ id: 'steam', name: 'Steam', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-steam', url: MC + 'geosite/steam.srs', desc: 'Домены магазина, клиента, CDN загрузки игр и сообщества Steam / Valve.', defPolicy: 'route' },
	{ id: 'category-games', name: 'Все игры (Category Games)', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-category-games', url: MC + 'geosite/category-games.srs', desc: 'Сводная база игровых платформ, лаунчеров и серверов.', defPolicy: 'route' },
	{ id: 'epicgames', name: 'Epic Games', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-epicgames', url: MC + 'geosite/epicgames.srs', desc: 'Epic Games Store, Unreal Engine, Fortnite и сервисы авторизации.', defPolicy: 'route' },
	{ id: 'riot', name: 'Riot Games', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-riot', url: MC + 'geosite/riot.srs', desc: 'League of Legends, Valorant, Riot Client.', defPolicy: 'route' },
	{ id: 'ea', name: 'Electronic Arts (EA)', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-ea', url: MC + 'geosite/ea.srs', desc: 'EA App, Origin, серверы игр Electronic Arts.', defPolicy: 'route' },
	{ id: 'blizzard', name: 'Blizzard / Battle.net', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-blizzard', url: MC + 'geosite/blizzard.srs', desc: 'Battle.net, World of Warcraft, Diablo, Overwatch.', defPolicy: 'route' },
	{ id: 'ubisoft', name: 'Ubisoft Connect', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-ubisoft', url: MC + 'geosite/ubisoft.srs', desc: 'Ubisoft Connect, Uplay и игровые сервисы.', defPolicy: 'route' },
	{ id: 'mojang', name: 'Minecraft / Mojang', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-mojang', url: MC + 'geosite/mojang.srs', desc: 'Авторизация Mojang, скины, Realms и сервисы Minecraft.', defPolicy: 'route' },
	{ id: 'roblox', name: 'Roblox', cat: 'games', kind: 'geosite', src: 'Forkop', tag: 'forkop-roblox', url: FK + 'roblox.srs', desc: 'Домены и игровые сервисы Roblox.', defPolicy: 'route' },
	{ id: 'supercell', name: 'Supercell', cat: 'games', kind: 'geosite', src: 'Forkop', tag: 'forkop-supercell', url: FK + 'supercell.srs', desc: 'Brawl Stars, Clash Royale, Clash of Clans.', defPolicy: 'route' },
	{ id: 'playstation', name: 'PlayStation Network', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-playstation', url: MC + 'geosite/playstation.srs', desc: 'PSN Store, обновления и мультиплеер PlayStation.', defPolicy: 'route' },
	{ id: 'xbox', name: 'Xbox Live', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-xbox', url: MC + 'geosite/xbox.srs', desc: 'Xbox Network, Game Pass и облачные сервисы.', defPolicy: 'route' },
	{ id: 'nintendo', name: 'Nintendo', cat: 'games', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-nintendo', url: MC + 'geosite/nintendo.srs', desc: 'Nintendo eShop, Switch Online и обновления.', defPolicy: 'route' },

	{ id: 'youtube', name: 'YouTube', cat: 'media', kind: 'geosite', src: 'Forkop', tag: 'forkop-youtube', url: FK + 'youtube.srs', desc: 'YouTube, googlevideo CDN и связанные видеосервисы.', defPolicy: 'route' },
	{ id: 'twitch', name: 'Twitch', cat: 'media', kind: 'geosite', src: 'Forkop', tag: 'forkop-twitch', url: FK + 'twitch.srs', desc: 'Стримы, чат и видеопотоки Twitch.', defPolicy: 'route' },
	{ id: 'spotify', name: 'Spotify', cat: 'media', kind: 'geosite', src: 'Forkop', tag: 'forkop-spotify', url: FK + 'spotify.srs', desc: 'Потоковое аудио и авторизация Spotify.', defPolicy: 'route' },
	{ id: 'netflix', name: 'Netflix (домены)', cat: 'media', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-netflix', url: MC + 'geosite/netflix.srs', desc: 'Платформа и видео-CDN Netflix.', defPolicy: 'route' },

	{ id: 'discord', name: 'Discord', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-discord', url: FK + 'discord.srs', desc: 'Текстовые каналы, медиа и голосовые серверы Discord.', defPolicy: 'route' },
	{ id: 'telegram', name: 'Telegram (домены)', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-telegram', url: FK + 'telegram.srs', desc: 'Веб-клиенты, t.me и домены Telegram.', defPolicy: 'route' },
	{ id: 'instagram', name: 'Instagram', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-instagram', url: FK + 'instagram.srs', desc: 'Лента, сторис и медиасерверы Instagram.', defPolicy: 'route' },
	{ id: 'x', name: 'X (Twitter)', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-x', url: FK + 'x.srs', desc: 'x.com, twitter.com и CDN twimg.', defPolicy: 'route' },
	{ id: 'facebook', name: 'Facebook / Meta', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-facebook', url: FK + 'facebook.srs', desc: 'Домены Meta / Facebook и CDN.', defPolicy: 'route' },
	{ id: 'tiktok', name: 'TikTok', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-tiktok', url: FK + 'tiktok.srs', desc: 'Видеолента и сервисы TikTok.', defPolicy: 'route' },
	{ id: 'whatsapp', name: 'WhatsApp', cat: 'social', kind: 'geosite', src: 'Forkop', tag: 'forkop-whatsapp', url: FK + 'whatsapp.srs', desc: 'Сервисы и веб-клиент WhatsApp.', defPolicy: 'route' },

	{ id: 'ai', name: 'AI (сводный список)', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-ai', url: FK + 'ai.srs', desc: 'Основные ИИ-сервисы (OpenAI, Claude, Gemini и др.).', defPolicy: 'route' },
	{ id: 'chatgpt', name: 'ChatGPT / OpenAI', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-chatgpt', url: FK + 'chatgpt.srs', desc: 'chatgpt.com, openai.com и API OpenAI.', defPolicy: 'route' },
	{ id: 'claude', name: 'Claude / Anthropic', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-claude', url: FK + 'claude.srs', desc: 'claude.ai и API Anthropic.', defPolicy: 'route' },
	{ id: 'gemini', name: 'Google Gemini', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-gemini', url: FK + 'gemini.srs', desc: 'gemini.google.com и AI Studio.', defPolicy: 'route' },
	{ id: 'github', name: 'GitHub', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-github', url: FK + 'github.srs', desc: 'github.com, raw, gists и релизы GitHub.', defPolicy: 'route' },
	{ id: 'google-play', name: 'Google Play', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-google-play', url: FK + 'google-play.srs', desc: 'Магазин приложений и загрузки Google Play.', defPolicy: 'route' },
	{ id: 'google', name: 'Google (все сервисы)', cat: 'ai_dev', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-google', url: MC + 'geosite/google.srs', desc: 'Полный список доменов Google.', defPolicy: 'route' },
	{ id: 'apple', name: 'Apple', cat: 'ai_dev', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-apple', url: MC + 'geosite/apple.srs', desc: 'App Store, iCloud, обновления iOS/macOS.', defPolicy: 'route' },
	{ id: 'microsoft', name: 'Microsoft', cat: 'ai_dev', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-microsoft', url: MC + 'geosite/microsoft.srs', desc: 'Windows Update, Office 365, OneDrive, Copilot.', defPolicy: 'route' },
	{ id: 'jetbrains', name: 'JetBrains', cat: 'ai_dev', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-jetbrains', url: MC + 'geosite/jetbrains.srs', desc: 'IDE, плагины и лицензирование JetBrains.', defPolicy: 'route' },
	{ id: 'docker', name: 'Docker Hub', cat: 'ai_dev', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-docker', url: MC + 'geosite/docker.srs', desc: 'docker.io, registry-1 и Docker Hub.', defPolicy: 'route' },
	{ id: 'cloudflare', name: 'Cloudflare (домены)', cat: 'ai_dev', kind: 'geosite', src: 'Forkop', tag: 'forkop-cloudflare', url: FK + 'cloudflare.srs', desc: 'Сервисы и сайты за Cloudflare.', defPolicy: 'route' },

	{ id: 'ru-blocked-all', name: 'РФ заблокированные (Все)', cat: 'ru_bypass', kind: 'geosite', src: 'Forkop', tag: 'forkop-ru-blocked-all', url: FK + 'ru-blocked-all.srs', desc: 'Объединённый список заблокированных ресурсов (РКН + гео).', defPolicy: 'route' },
	{ id: 'ru-blocked-rkn', name: 'РФ заблокированные (РКН)', cat: 'ru_bypass', kind: 'geosite', src: 'Forkop', tag: 'forkop-ru-blocked-rkn', url: FK + 'ru-blocked-rkn.srs', desc: 'Списки ресурсов по реестру РКН.', defPolicy: 'route' },
	{ id: 'ru-blocked-geo', name: 'РФ заблокированные (Geo)', cat: 'ru_bypass', kind: 'geosite', src: 'Forkop', tag: 'forkop-ru-blocked-geo', url: FK + 'ru-blocked-geo.srs', desc: 'Зарубежные сервисы с геоблокировкой для РФ.', defPolicy: 'route' },
	{ id: 'ru-only', name: 'Только РФ (напрямую)', cat: 'ru_bypass', kind: 'geosite', src: 'Forkop', tag: 'forkop-ru-only', url: FK + 'ru-only.srs', desc: 'Российские ресурсы для гарантированного прямого подключения.', defPolicy: 'direct' },
	{ id: 'category-ru', name: 'Сайты РФ (MetaCubeX)', cat: 'ru_bypass', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-category-ru', url: MC + 'geosite/category-ru.srs', desc: 'Крупные российские сервисы и банки.', defPolicy: 'direct' },
	{ id: 'category-gov-ru', name: 'Госсайты РФ', cat: 'ru_bypass', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-category-gov-ru', url: MC + 'geosite/category-gov-ru.srs', desc: 'Госуслуги, налоговая и государственные домены РФ.', defPolicy: 'direct' },

	{ id: 'ads-forkop', name: 'Реклама (Forkop Ads)', cat: 'ads', kind: 'geosite', src: 'Forkop', tag: 'forkop-ads', url: FK + 'ads.srs', desc: 'Рекламные домены и счётчики.', defPolicy: 'reject' },
	{ id: 'ads-all', name: 'Реклама и трекеры (All)', cat: 'ads', kind: 'geosite', src: 'MetaCubeX', tag: 'geosite-category-ads-all', url: MC + 'geosite/category-ads-all.srs', desc: 'Расширенная база рекламы и аналитики.', defPolicy: 'reject' },

	{ id: 'geoip-telegram', name: 'GeoIP Telegram', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-telegram', url: MC + 'geoip/telegram.srs', desc: 'IP-подсети серверов Telegram (нужно для голосовых звонков и DC).', defPolicy: 'route' },
	{ id: 'geoip-cloudflare', name: 'GeoIP Cloudflare', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-cloudflare', url: MC + 'geoip/cloudflare.srs', desc: 'Диапазоны IP-адресов Cloudflare.', defPolicy: 'route' },
	{ id: 'geoip-google', name: 'GeoIP Google', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-google', url: MC + 'geoip/google.srs', desc: 'Диапазоны IP-адресов Google.', defPolicy: 'route' },
	{ id: 'geoip-netflix', name: 'GeoIP Netflix', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-netflix', url: MC + 'geoip/netflix.srs', desc: 'Диапазоны IP-адресов Netflix.', defPolicy: 'route' },
	{ id: 'geoip-twitter', name: 'GeoIP X / Twitter', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-twitter', url: MC + 'geoip/twitter.srs', desc: 'Диапазоны IP-адресов Twitter / X.', defPolicy: 'route' },
	{ id: 'geoip-ru', name: 'GeoIP Россия (RU)', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-ru', url: MC + 'geoip/ru.srs', desc: 'IP-подсети Российской Федерации (удобно для прямого трафика).', defPolicy: 'direct' },
	{ id: 'geoip-private', name: 'GeoIP Локальные сети', cat: 'geoip', kind: 'geoip', src: 'MetaCubeX', tag: 'geoip-private', url: MC + 'geoip/private.srs', desc: 'Локальные подсети RFC1918/ULA для direct.', defPolicy: 'direct' }
];

function catLabel(id) {
	var f = CATEGORIES.find(function(c) { return c[0] === id; });
	return f ? f[1] : id;
}

return baseclass.extend({
	CATEGORIES: CATEGORIES,
	CATALOG: CATALOG,
	MC: MC,
	catLabel: catLabel
});
