import crypto from "node:crypto";

export const WECHAT_STATE_COOKIE = "socthink_parent_wechat_state";
export const WECHAT_CALLBACK_ORIGIN = (process.env.WECHAT_CALLBACK_ORIGIN || "https://socthink.cn").replace(/\/$/, "");

export type WechatLoginMode = "website" | "official_account";

export function wechatLoginMode(): WechatLoginMode {
  const raw = (process.env.WECHAT_LOGIN_MODE || "official_account").trim().toLowerCase();
  if (raw === "official_account" || raw === "service_account" || raw === "mp") return "official_account";
  return "website";
}

function wechatCredentials(mode: WechatLoginMode) {
  const appid = (mode === "website" ? process.env.WECHAT_WEBSITE_APPID : process.env.WECHAT_OPEN_APPID)?.trim();
  const secret = (mode === "website" ? process.env.WECHAT_WEBSITE_SECRET : process.env.WECHAT_OPEN_SECRET)?.trim();
  return { appid, secret };
}

export function wechatConfigured(mode: WechatLoginMode = wechatLoginMode()) {
  const { appid, secret } = wechatCredentials(mode);
  return Boolean(appid && secret);
}

export function newWechatState() {
  return crypto.randomBytes(24).toString("hex");
}

export function wechatAuthorizeUrl(
  state: string, forcedMode?: WechatLoginMode,
  officialScope: "snsapi_base" | "snsapi_userinfo" = "snsapi_base",
) {
  const mode = forcedMode || wechatLoginMode();
  const { appid } = wechatCredentials(mode);
  if (!appid) throw new Error("微信登录尚未配置");

  const redirect = encodeURIComponent(`${WECHAT_CALLBACK_ORIGIN}/api/auth/parent/wechat/callback`);

  if (mode === "official_account") {
    return `https://open.weixin.qq.com/connect/oauth2/authorize?appid=${encodeURIComponent(appid)}&redirect_uri=${redirect}&response_type=code&scope=${officialScope}&state=${encodeURIComponent(state)}#wechat_redirect`;
  }

  return `https://open.weixin.qq.com/connect/qrconnect?appid=${encodeURIComponent(appid)}&redirect_uri=${redirect}&response_type=code&scope=snsapi_login&state=${encodeURIComponent(state)}#wechat_redirect`;
}

export async function wechatUserInfo(code: string, forcedMode?: WechatLoginMode) {
  const mode = forcedMode || wechatLoginMode();
  const { appid, secret } = wechatCredentials(mode);
  if (!appid || !secret) throw new Error("微信登录尚未配置");

  const tokenUrl = new URL("https://api.weixin.qq.com/sns/oauth2/access_token");
  tokenUrl.search = new URLSearchParams({
    appid,
    secret,
    code,
    grant_type: "authorization_code",
  }).toString();

  const tokenResponse = await fetch(tokenUrl, { cache: "no-store" });
  const token = await tokenResponse.json() as Record<string, unknown>;
  if (!tokenResponse.ok || token.errcode || !token.access_token || !token.openid) {
    // Only error codes and transport status may be logged: the request URL
    // contains AppSecret and the one-time OAuth code.
    const errcode = Number.isSafeInteger(token.errcode) ? token.errcode : null;
    console.warn("[wechat-auth] oauth_token_exchange_failed", {
      mode, upstreamStatus: tokenResponse.status, upstreamErrcode: errcode,
    });
    throw new Error("微信授权失败");
  }

  const tokenScope=String(token.scope||"");
  if (!tokenScope.includes("snsapi_userinfo") && !tokenScope.includes("snsapi_login")) {
    return {
      wechatId: String(token.unionid || token.openid),
      unionId: typeof token.unionid==="string"&&token.unionid?token.unionid:undefined,
      oauthMode: mode,
      openId: String(token.openid),
      name: "微信用户",
    };
  }
  const infoUrl = new URL("https://api.weixin.qq.com/sns/userinfo");
  infoUrl.search = new URLSearchParams({
    access_token: String(token.access_token),
    openid: String(token.openid),
    lang: "zh_CN",
  }).toString();

  const infoResponse = await fetch(infoUrl, { cache: "no-store" });
  const info = await infoResponse.json() as Record<string, unknown>;
  if (!infoResponse.ok || info.errcode || !info.openid) {
    const errcode = Number.isSafeInteger(info.errcode) ? info.errcode : null;
    console.warn("[wechat-auth] oauth_userinfo_failed", {
      mode, upstreamStatus: infoResponse.status, upstreamErrcode: errcode,
    });
    throw new Error("微信用户信息获取失败");
  }

  return {
    wechatId: String(info.unionid || token.unionid || info.openid),
    unionId: typeof info.unionid==="string"&&info.unionid?info.unionid:
      typeof token.unionid==="string"&&token.unionid?token.unionid:undefined,
    oauthMode: mode,
    openId: String(info.openid),
    name: String(info.nickname || "微信用户"),
    avatarUrl: typeof info.headimgurl === "string" ? info.headimgurl : undefined,
  };
}


/**
 * Native Android OpenSDK login is a distinct WeChat application type.
 * Its AppID/secret must belong to the same WeChat Open Platform account as
 * the existing website/Official Account apps so UnionID can link identities.
 */
export function wechatAndroidConfigured(): boolean {
  const appid=(process.env.WECHAT_ANDROID_APPID||"").trim();
  const secret=(process.env.WECHAT_ANDROID_SECRET||"").trim();
  const otherAppIds=[process.env.WECHAT_WEBSITE_APPID,process.env.WECHAT_OPEN_APPID].map(v=>(v||"").trim());
  return /^wx[A-Za-z0-9]{16}$/.test(appid) && secret.length>=16 && secret.length<=128 && !otherAppIds.includes(appid);
}

export async function wechatAndroidUserInfo(code: string) {
  const appid=(process.env.WECHAT_ANDROID_APPID||"").trim();
  const secret=(process.env.WECHAT_ANDROID_SECRET||"").trim();
  if (!wechatAndroidConfigured()) throw new Error("WECHAT_ANDROID_NOT_CONFIGURED");
  if (typeof code!=="string" || !/^[A-Za-z0-9_-]{16,256}$/.test(code)) {
    throw new Error("WECHAT_CODE_INVALID");
  }

  // One deadline for both upstream calls; do not follow redirects carrying credentials.
  const signal=AbortSignal.timeout(4000);
  const tokenUrl=new URL("https://api.weixin.qq.com/sns/oauth2/access_token");
  tokenUrl.search=new URLSearchParams({appid,secret,code,grant_type:"authorization_code"}).toString();
  const tokenResponse=await fetch(tokenUrl,{cache:"no-store",redirect:"error",signal});
  if(tokenResponse.status===429||tokenResponse.status>=500)throw new Error("WECHAT_UPSTREAM_UNAVAILABLE");
  const token=await tokenResponse.json() as Record<string,unknown>;
  if (!tokenResponse.ok || token.errcode || typeof token.access_token!=="string" ||
      typeof token.openid!=="string" || !token.openid) {
    const errcode=Number.isSafeInteger(token.errcode)?token.errcode:null;
    console.warn("[wechat-auth] android_token_exchange_failed",{
      mode:"android_app",upstreamStatus:tokenResponse.status,upstreamErrcode:errcode,
    });
    throw new Error("WECHAT_CODE_INVALID");
  }

  const accessToken=String(token.access_token);
  const tokenOpenId=String(token.openid);
  const tokenUnionId=typeof token.unionid==="string"&&token.unionid?token.unionid:undefined;
  const scope=String(token.scope||"");
  let profile:Record<string,unknown>={};
  if (scope.split(/[,\s]+/).includes("snsapi_userinfo")) {
    const infoUrl=new URL("https://api.weixin.qq.com/sns/userinfo");
    infoUrl.search=new URLSearchParams({access_token:accessToken,openid:tokenOpenId,lang:"zh_CN"}).toString();
    const infoResponse=await fetch(infoUrl,{cache:"no-store",redirect:"error",signal});
    const info=await infoResponse.json() as Record<string,unknown>;
    if (infoResponse.ok && !info.errcode && typeof info.openid==="string" && info.openid) {
      if (info.openid!==tokenOpenId) throw new Error("WECHAT_OPENID_MISMATCH");
      profile=info;
    } else {
      const errcode=Number.isSafeInteger(info.errcode)?info.errcode:null;
      console.warn("[wechat-auth] android_userinfo_unavailable",{
        mode:"android_app",upstreamStatus:infoResponse.status,upstreamErrcode:errcode,
      });
    }
  }

  const infoUnionId=typeof profile.unionid==="string"&&profile.unionid?profile.unionid:undefined;
  if (tokenUnionId && infoUnionId && tokenUnionId!==infoUnionId) {
    throw new Error("WECHAT_UNIONID_MISMATCH");
  }
  const unionId=infoUnionId||tokenUnionId;
  // Do not silently create a second central account from an AppID-scoped OpenID.
  if (!unionId) throw new Error("WECHAT_UNIONID_REQUIRED");

  return {
    wechatId:unionId,
    unionId,
    openId:tokenOpenId,
    oauthMode:"android_app" as const,
    name:typeof profile.nickname==="string"&&profile.nickname.trim()
      ? profile.nickname.trim().slice(0,60) : "微信用户",
    avatarUrl:typeof profile.headimgurl==="string"?profile.headimgurl:undefined,
  };
}
