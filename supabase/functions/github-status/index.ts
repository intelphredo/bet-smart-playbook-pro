import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { fetchWithTimeout } from "../_shared/fetch-utils.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

const GATEWAY_URL = "https://connector-gateway.lovable.dev/github";

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "GET" && req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  const authHeader = req.headers.get("authorization");
  if (!authHeader) {
    return jsonResponse({ error: "Authentication required" }, 401);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!supabaseUrl || !supabaseKey) {
    return jsonResponse({ error: "Authentication service is not configured" }, 500);
  }

  try {
    const supabase = createClient(supabaseUrl, supabaseKey);
    const token = authHeader.replace(/^Bearer\s+/i, "");
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);

    if (userError || !user) {
      return jsonResponse({ error: "Invalid authentication" }, 401);
    }

    const checkedAt = new Date().toISOString();
    const githubApiKey = Deno.env.get("GITHUB_API_KEY");
    const lovableApiKey = Deno.env.get("LOVABLE_API_KEY");

    if (!githubApiKey || !lovableApiKey) {
      return jsonResponse({
        status: "not_connected",
        account: null,
        repository: null,
        checkedAt,
        repositoryMessage: "Connect GitHub to see repository details.",
      });
    }

    const gatewayHeaders = {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${lovableApiKey}`,
      "X-Connection-Api-Key": githubApiKey,
    };

    const userResponse = await fetchWithTimeout(`${GATEWAY_URL}/user`, {
      headers: gatewayHeaders,
      timeout: 10000,
    });
    const userBody = await userResponse.text();

    if (!userResponse.ok) {
      console.error(`GitHub status check failed [${userResponse.status}]: ${userBody}`);
      return jsonResponse({
        status: "error",
        account: null,
        repository: null,
        checkedAt,
        providerStatus: userResponse.status,
        details: userBody.slice(0, 500),
      });
    }

    const githubUser = JSON.parse(userBody) as { login?: unknown };
    const account = typeof githubUser.login === "string" ? githubUser.login : null;
    const configuredRepository = Deno.env.get("GITHUB_REPOSITORY")?.trim() ?? "";
    let repository: Record<string, unknown> | null = null;
    let repositoryMessage = "No repository is configured for this app.";

    if (configuredRepository) {
      const repositoryMatch = /^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/.exec(configuredRepository);
      if (!repositoryMatch) {
        repositoryMessage = "The configured repository name is invalid.";
      } else {
        const [, owner, repo] = repositoryMatch;
        const repositoryResponse = await fetchWithTimeout(
          `${GATEWAY_URL}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
          { headers: gatewayHeaders, timeout: 10000 },
        );
        const repositoryBody = await repositoryResponse.text();

        if (!repositoryResponse.ok) {
          console.error(`GitHub repository check failed [${repositoryResponse.status}]: ${repositoryBody}`);
          repositoryMessage = "The configured repository could not be accessed.";
        } else {
          const githubRepository = JSON.parse(repositoryBody) as {
            full_name?: unknown;
            html_url?: unknown;
            default_branch?: unknown;
            private?: unknown;
          };

          if (typeof githubRepository.full_name === "string" && typeof githubRepository.html_url === "string") {
            repository = {
              fullName: githubRepository.full_name,
              url: githubRepository.html_url,
              defaultBranch: typeof githubRepository.default_branch === "string" ? githubRepository.default_branch : null,
              isPrivate: githubRepository.private === true,
            };
            repositoryMessage = "";
          } else {
            repositoryMessage = "GitHub did not return repository details.";
          }
        }
      }
    }

    return jsonResponse({
      status: "connected",
      account,
      repository,
      checkedAt,
      ...(repositoryMessage ? { repositoryMessage } : {}),
    });
  } catch (error) {
    console.error("GitHub status function error:", error);
    return jsonResponse({
      status: "error",
      account: null,
      repository: null,
      checkedAt: new Date().toISOString(),
      message: "GitHub status could not be checked.",
    });
  }
});
