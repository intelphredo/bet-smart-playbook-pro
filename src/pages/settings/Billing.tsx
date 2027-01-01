import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useAuth } from "@/hooks/useAuth";
import { useSubscription } from "@/hooks/useSubscription";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { 
  Crown, 
  Star, 
  Trophy, 
  ArrowLeft, 
  CreditCard, 
  Calendar, 
  AlertCircle,
  Loader2
} from "lucide-react";
import { toast } from "sonner";
import { format } from "@/lib/appTime";

const Billing = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { user, loading: authLoading } = useAuth();
  const { 
    subscription, 
    tier, 
    isActive, 
    isTrialing, 
    loading: subLoading, 
    getDaysUntilRenewal,
    openCustomerPortal,
  } = useSubscription();
  const [portalLoading, setPortalLoading] = useState(false);

  // Handle success/cancel from Stripe redirect
  useEffect(() => {
    if (searchParams.get("success") === "true") {
      toast.success("Subscription Activated!", {
        description: "Welcome to premium! Your subscription is now active.",
      });
    } else if (searchParams.get("canceled") === "true") {
      toast("Checkout Canceled", {
        description: "No worries! You can subscribe anytime.",
      });
    }
  }, [searchParams, toast]);

  // Redirect if not authenticated
  useEffect(() => {
    if (!authLoading && !user) {
      navigate("/auth");
    }
  }, [user, authLoading, navigate]);

  const handleManageBilling = async () => {
    setPortalLoading(true);
    try {
      await openCustomerPortal();
    } finally {
      setPortalLoading(false);
    }
  };

  if (authLoading || subLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const daysUntilRenewal = getDaysUntilRenewal();

  return (
    <div className="container max-w-6xl py-8 px-4 sm:px-6">
      {/* Header */}
      <div className="flex items-center gap-4 mb-8">
        <Button 
          variant="ghost" 
          size="icon"
          onClick={() => navigate(-1)}
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h1 className="text-2xl font-bold">Billing & Subscription</h1>
          <p className="text-muted-foreground">Manage your subscription and billing details</p>
        </div>
      </div>

      {/* Current Plan Card */}
      {isActive && subscription && (
        <Card className="mb-8 border-primary/20">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-full bg-primary/10">
                  {tier === "elite" ? (
                    <Trophy className="h-5 w-5 text-primary" />
                  ) : tier === "pro" ? (
                    <Crown className="h-5 w-5 text-primary" />
                  ) : (
                    <Star className="h-5 w-5 text-primary" />
                  )}
                </div>
                <div>
                  <CardTitle className="capitalize">{tier} Plan</CardTitle>
                  <CardDescription>
                    {isTrialing ? "Trial Period" : "Active Subscription"}
                  </CardDescription>
                </div>
              </div>
              <Badge variant={isTrialing ? "secondary" : "default"}>
                {isTrialing ? "Trial" : "Active"}
              </Badge>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <Separator />
            
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">
                    {isTrialing ? "Trial Ends" : "Next Billing Date"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {subscription.current_period_end 
                      ? format(new Date(subscription.current_period_end), "MMMM d, yyyy")
                      : "N/A"}
                    {daysUntilRenewal !== null && (
                      <span className="ml-1">({daysUntilRenewal} days)</span>
                    )}
                  </p>
                </div>
              </div>
              
              <div className="flex items-center gap-3">
                <CreditCard className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">Billing</p>
                  <p className="text-sm text-muted-foreground">
                    {subscription.cancel_at_period_end 
                      ? "Cancels at period end" 
                      : "Renews automatically"}
                  </p>
                </div>
              </div>
            </div>

            {subscription.cancel_at_period_end && (
              <div className="flex items-center gap-2 p-3 rounded-lg bg-destructive/10 text-destructive">
                <AlertCircle className="h-4 w-4" />
                <p className="text-sm">
                  Your subscription will end on {subscription.current_period_end 
                    ? format(new Date(subscription.current_period_end), "MMMM d, yyyy")
                    : "N/A"}
                </p>
              </div>
            )}

            <Button 
              onClick={handleManageBilling}
              disabled={portalLoading}
              className="w-full sm:w-auto"
            >
              {portalLoading ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <CreditCard className="h-4 w-4 mr-2" />
              )}
              Manage Billing
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Nothing is for sale until a plan unlocks something real */}
      {!isActive && (
        <Card>
          <CardHeader>
            <CardTitle>EdgeIQ is free right now</CardTitle>
            <CardDescription>
              Every feature is included and there is nothing to buy. If paid plans come back, this page will list
              exactly what they add.
            </CardDescription>
          </CardHeader>
        </Card>
      )}
    </div>
  );
};

export default Billing;
