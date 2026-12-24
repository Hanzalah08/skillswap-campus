import { Router } from 'express';
import type { Request, Response } from 'express';
import { User } from '../config/db.ts';
import { signAccessToken, setSessionCookie } from '../middleware/auth.ts';
import {
  STATE_COOKIE_NAME,
  consumeOAuthState,
  createOAuthState,
  generatePkcePair,
  getRedirectUri,
  renderOAuthCallbackHtml,
  type OAuthProvider,
} from '../utils/oauthHelpers.ts';

export const oauthApiRouter = Router();
export const oauthCallbackRouter = Router();

interface NormalizedOAuthProfile {
  provider: OAuthProvider;
  oauthId: string;
  name: string;
  email: string;
  avatarUrl: string;
}

function parseProvider(raw: string | undefined): OAuthProvider | null {
  if (raw === 'google' || raw === 'facebook' || raw === 'twitter') {
    return raw;
  }
  return null;
}

function getProviderCredentials(provider: OAuthProvider): {
  clientId: string;
  clientSecret: string;
} {
  if (provider === 'google') {
    return {
      clientId: process.env['GOOGLE_CLIENT_ID']?.trim() || '',
      clientSecret: process.env['GOOGLE_CLIENT_SECRET']?.trim() || '',
    };
  }
  if (provider === 'facebook') {
    return {
      clientId: process.env['FACEBOOK_CLIENT_ID']?.trim() || '',
      clientSecret: process.env['FACEBOOK_CLIENT_SECRET']?.trim() || '',
    };
  }
  return {
    clientId: process.env['TWITTER_CLIENT_ID']?.trim() || '',
    clientSecret: process.env['TWITTER_CLIENT_SECRET']?.trim() || '',
  };
}

function sanitizeAvatarUrl(url: unknown): string {
  if (typeof url !== 'string' || !url.trim()) return '';
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function getStateCookieOptions(req: Request) {
  const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    path: '/auth/callback',
  };
}

// 1. Return provider authorization URL & bind single-use state nonce cookie
oauthApiRouter.get('/:provider/url', (req: Request, res: Response) => {
  const provider = parseProvider(req.params.provider);
  if (!provider) {
    res.status(404).json({ error: 'Unsupported OAuth provider.' });
    return;
  }

  const { clientId, clientSecret } = getProviderCredentials(provider);
  if (!clientId || (provider !== 'twitter' && !clientSecret)) {
    res.status(400).json({
      error: `${provider.charAt(0).toUpperCase() + provider.slice(1)} sign-in is not configured yet.`,
    });
    return;
  }

  const redirectUri = getRedirectUri(provider);
  let authUrl = '';

  if (provider === 'google') {
    const { state, nonce } = createOAuthState('google');
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...getStateCookieOptions(req),
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      state,
      access_type: 'online',
      prompt: 'select_account',
    });
    authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  } else if (provider === 'facebook') {
    const { state, nonce } = createOAuthState('facebook');
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...getStateCookieOptions(req),
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'email,public_profile',
      state,
    });
    authUrl = `https://www.facebook.com/v19.0/dialog/oauth?${params.toString()}`;
  } else {
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const { state, nonce } = createOAuthState('twitter', codeVerifier);
    res.cookie(STATE_COOKIE_NAME, nonce, {
      ...getStateCookieOptions(req),
      maxAge: 10 * 60 * 1000,
    });
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: 'users.read tweet.read',
      state,
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
    });
    authUrl = `https://twitter.com/i/oauth2/authorize?${params.toString()}`;
  }

  res.json({ url: authUrl });
});

async function exchangeProviderProfile(
  provider: OAuthProvider,
  code: string,
  codeVerifier?: string
): Promise<NormalizedOAuthProfile> {
  const { clientId, clientSecret } = getProviderCredentials(provider);
  const redirectUri = getRedirectUri(provider);

  if (provider === 'google') {
    const tokenResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const tokenData = (await tokenResp.json()) as { access_token?: string; error?: string };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error || 'Google token exchange failed');
    }

    const userResp = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    });
    const profile = (await userResp.json()) as {
      sub?: string;
      name?: string;
      email?: string;
      picture?: string;
    };
    if (!userResp.ok || !profile.sub) {
      throw new Error('Failed to fetch Google user profile');
    }

    return {
      provider: 'google',
      oauthId: String(profile.sub),
      name: profile.name?.trim() || 'Google Student',
      email: (profile.email || `${profile.sub}@google.oauth.local`).toLowerCase(),
      avatarUrl: sanitizeAvatarUrl(profile.picture),
    };
  }

  if (provider === 'facebook') {
    const tokenResp = await fetch('https://graph.facebook.com/v19.0/oauth/access_token', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        code,
      }),
    });
    const tokenData = (await tokenResp.json()) as {
      access_token?: string;
      error?: { message?: string };
    };
    if (!tokenResp.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || 'Facebook token exchange failed');
    }

    const userResp = await fetch(
      'https://graph.facebook.com/v19.0/me?fields=id,name,email,picture.type(large)',
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    const profile = (await userResp.json()) as {
      id?: string;
      name?: string;
      email?: string;
      picture?: { data?: { url?: string } };
    };
    if (!userResp.ok || !profile.id) {
      throw new Error('Failed to fetch Facebook user profile');
    }

    return {
      provider: 'facebook',
      oauthId: String(profile.id),
      name: profile.name?.trim() || 'Facebook Student',
      email: (profile.email || `${profile.id}@facebook.oauth.local`).toLowerCase(),
      avatarUrl: sanitizeAvatarUrl(profile.picture?.data?.url),
    };
  }

  // Twitter / X OAuth 2.0 + PKCE
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/x-www-form-urlencoded',
  };
  if (clientSecret) {
    const basicCreds = Buffer.from(`${clientId}:${clientSecret}`).toString('base64');
    headers.Authorization = `Basic ${basicCreds}`;
  }

  const bodyParams = new URLSearchParams({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri,
    client_id: clientId,
    code_verifier: codeVerifier || '',
  });

  const tokenResp = await fetch('https://api.x.com/2/oauth2/token', {
    method: 'POST',
    headers,
    body: bodyParams,
  });
  const tokenData = (await tokenResp.json()) as {
    access_token?: string;
    error_description?: string;
    error?: string;
  };
  if (!tokenResp.ok || !tokenData.access_token) {
    throw new Error(tokenData.error_description || tokenData.error || 'Twitter token exchange failed');
  }

  const userResp = await fetch(
    'https://api.x.com/2/users/me?user.fields=profile_image_url,name,username',
    {
      headers: { Authorization: `Bearer ${tokenData.access_token}` },
    }
  );
  const userJson = (await userResp.json()) as {
    data?: {
      id?: string;
      name?: string;
      username?: string;
      profile_image_url?: string;
    };
  };
  const profile = userJson.data;
  if (!userResp.ok || !profile?.id) {
    throw new Error('Failed to fetch Twitter user profile');
  }

  const handle = profile.username?.trim() || profile.id;
  return {
    provider: 'twitter',
    oauthId: String(profile.id),
    name: profile.name?.trim() || `@${handle}`,
    email: `${handle.toLowerCase()}@twitter.oauth.local`,
    avatarUrl: sanitizeAvatarUrl(profile.profile_image_url),
  };
}

// 2. Callback handler - register BOTH with and without trailing slash
oauthCallbackRouter.get(
  ['/callback/:provider', '/callback/:provider/'],
  async (req: Request, res: Response) => {
    const provider = parseProvider(req.params.provider);
    if (!provider) {
      res.status(400).type('html').send(renderOAuthCallbackHtml(false, 'Unsupported OAuth provider'));
      return;
    }

    const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
    const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
    const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
    const stateNonce = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;

    res.clearCookie(STATE_COOKIE_NAME, getStateCookieOptions(req));

    const stateCheck = consumeOAuthState(provider, state, stateNonce);
    if (error || !code || !stateCheck.valid) {
      res
        .status(400)
        .type('html')
        .send(renderOAuthCallbackHtml(false, error || 'Invalid or expired OAuth state'));
      return;
    }

    try {
      const profile = await exchangeProviderProfile(provider, code, stateCheck.codeVerifier);

      let user = await User.findOne({
        oauthProvider: profile.provider,
        oauthId: profile.oauthId,
      });

      if (!user && !profile.email.endsWith('.oauth.local')) {
        user = await User.findOne({ email: profile.email });
        if (user) {
          user = await User.findByIdAndUpdate(
            String(user._id),
            {
              oauthProvider: profile.provider,
              oauthId: profile.oauthId,
              ...(profile.avatarUrl && !user.avatarUrl ? { avatarUrl: profile.avatarUrl } : {}),
            },
            { returnDocument: 'after' }
          );
        }
      }

      if (!user) {
        user = await User.create({
          name: profile.name,
          email: profile.email,
          passwordHash: '',
          oauthProvider: profile.provider,
          oauthId: profile.oauthId,
          avatarUrl: profile.avatarUrl,
          role: 'student',
          department: 'Software Engineering',
          semester: 4,
          isOnline: true,
          lastSeen: new Date(),
        });
      } else {
        if (user.isBlocked) {
          res
            .status(403)
            .type('html')
            .send(renderOAuthCallbackHtml(false, 'This account has been suspended by an administrator.'));
          return;
        }
        user = await User.findByIdAndUpdate(
          String(user._id),
          { isOnline: true, lastSeen: new Date() },
          { returnDocument: 'after' }
        );
      }

      const role = user?.role === 'admin' ? 'admin' : 'student';
      const token = signAccessToken({
        userId: String(user?._id),
        role,
        email: String(user?.email || profile.email),
      });
      setSessionCookie(req, res, token);

      res.type('html').send(renderOAuthCallbackHtml(true));
    } catch (err) {
      console.error(`[SkillSwap OAuth ${provider}] Callback error:`, err);
      // Avoid 502/503/504 which AI Studio's Nginx proxy intercepts with warmup.html
      res
        .status(500)
        .type('html')
        .send(renderOAuthCallbackHtml(false, 'OAuth sign-in failed. Please try again.'));
    }
  }
);
