import { APP_TIME_ZONE } from "@/lib/appTime";
import { useQuery } from '@tanstack/react-query';
import { FunctionsHttpError } from '@supabase/supabase-js';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  GitBranch,
  Github,
  Info,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';

type ConnectionStatus = 'connected' | 'not_connected' | 'error';
type DisplayStatus = ConnectionStatus | 'preview';

interface GitHubRepository {
  fullName: string;
  url: string;
  defaultBranch: string | null;
  isPrivate: boolean;
}

interface GitHubStatusResponse {
  status: ConnectionStatus;
  account: string | null;
  repository: GitHubRepository | null;
  checkedAt: string;
  repositoryMessage?: string;
}

const statusLabels: Record<DisplayStatus, string> = {
  connected: 'Connected',
  not_connected: 'Not connected',
  error: 'Needs attention',
  preview: 'Preview mode',
};

export default function GitHubIntegrationStatus() {
  const { user, isDevMode } = useAuth();
  const canCheck = Boolean(user) && !isDevMode;
  const statusQuery = useQuery<GitHubStatusResponse>({
    queryKey: ['github-integration-status'],
    enabled: canCheck,
    retry: false,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke<GitHubStatusResponse>('github-status', {
        method: 'GET',
      });

      if (error) {
        if (error instanceof FunctionsHttpError) {
          const details = await error.context.text();
          throw new Error(details || 'Unable to check GitHub status.');
        }
        throw error;
      }

      if (!data) {
        throw new Error('GitHub status was not returned.');
      }

      return data;
    },
  });

  const status: DisplayStatus = isDevMode
    ? 'preview'
    : statusQuery.isError
      ? 'error'
      : statusQuery.data?.status ?? 'not_connected';
  const repository = statusQuery.data?.repository ?? null;
  const checkedAt = statusQuery.data?.checkedAt ? new Date(statusQuery.data.checkedAt) : null;
  const checkedLabel = checkedAt && !Number.isNaN(checkedAt.getTime())
    ? checkedAt.toLocaleTimeString([], { timeZone: APP_TIME_ZONE, hour: '2-digit', minute: '2-digit' })
    : null;

  const statusIcon = {
    connected: <CheckCircle2 className="h-3.5 w-3.5" />,
    not_connected: <XCircle className="h-3.5 w-3.5" />,
    error: <AlertCircle className="h-3.5 w-3.5" />,
    preview: <Info className="h-3.5 w-3.5" />,
  }[status];

  const badgeVariant = status === 'connected'
    ? 'success'
    : status === 'error'
      ? 'destructive'
      : status === 'not_connected'
        ? 'secondary'
        : 'outline';

  return (
    <Card className="border-primary/10">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="flex items-center gap-3">
          <div className="rounded-lg bg-primary/10 p-2 text-primary">
            <Github className="h-5 w-5" />
          </div>
          <div>
            <CardTitle>GitHub</CardTitle>
            <CardDescription>Connection and repository status for this app</CardDescription>
          </div>
        </div>
        <Badge variant={badgeVariant} className="shrink-0 gap-1.5">
          {statusIcon}
          {statusLabels[status]}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-5">
        {statusQuery.isLoading && canCheck ? (
          <div className="space-y-4" aria-label="Checking GitHub connection">
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Checking GitHub connection…
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-16" />
            </div>
          </div>
        ) : (
          <>
            {status === 'error' && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>GitHub could not be verified</AlertTitle>
                <AlertDescription>
                  Check the GitHub connection in Lovable, then try again. Your credentials are kept on the server.
                </AlertDescription>
              </Alert>
            )}

            {status === 'preview' && (
              <Alert>
                <Info className="h-4 w-4" />
                <AlertTitle>Live status is unavailable in preview mode</AlertTitle>
                <AlertDescription>
                  Sign in to check the app&apos;s GitHub connection.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-lg border bg-background/50 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Connection</p>
                <p className="mt-2 text-sm font-medium">
                  {status === 'connected'
                    ? statusQuery.data?.account
                      ? `Connected as ${statusQuery.data.account}`
                      : 'GitHub API connected'
                    : status === 'error'
                      ? 'Connection needs attention'
                      : status === 'preview'
                        ? 'Sign in to check'
                        : 'No GitHub API connection'}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {status === 'connected' ? 'The GitHub API is responding.' : 'GitHub API access for this app'}
                </p>
              </div>

              <div className="rounded-lg border bg-background/50 p-4">
                <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Repository</p>
                {repository ? (
                  <div className="mt-2 space-y-1">
                    <a
                      href={repository.url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 text-sm font-medium text-primary hover:underline"
                    >
                      {repository.fullName}
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                    {repository.defaultBranch && (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <GitBranch className="h-3.5 w-3.5" />
                        {repository.defaultBranch}
                        {repository.isPrivate ? ' · Private' : ' · Public'}
                      </p>
                    )}
                  </div>
                ) : (
                  <>
                    <p className="mt-2 text-sm font-medium">
                      {status === 'connected' ? 'No repository configured' : 'Not available'}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {statusQuery.data?.repositoryMessage ?? 'A linked repository will appear here when configured.'}
                    </p>
                  </>
                )}
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-xs text-muted-foreground">
                {checkedLabel ? `Last checked at ${checkedLabel}` : 'Status is checked when this panel loads.'}
              </p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void statusQuery.refetch()}
                disabled={!canCheck || statusQuery.isRefetching}
              >
                {statusQuery.isRefetching ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="mr-2 h-4 w-4" />
                )}
                Check again
              </Button>
            </div>
          </>
        )}

        <div className="rounded-lg border border-dashed border-primary/20 bg-primary/5 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">About Lovable code sync</p>
          <p className="mt-1">
            Lovable&apos;s GitHub code-sync link is managed in Project Settings → Git. This panel checks the app&apos;s GitHub API connection and does not verify code sync.
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
