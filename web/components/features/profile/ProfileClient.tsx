"use client";

import React, { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { createClient } from "@/lib/supabase/client";
import { ProfileForm } from "@/components/features/profile/ProfileForm";
import { PasswordChangeForm } from "@/components/features/profile/PasswordChangeForm";
import { TwoFactorAuthForm } from "@/components/features/profile/TwoFactorAuthForm";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { User, Lock, Shield, AlertCircle, CheckCircle } from "lucide-react";
import { toast } from "sonner";

interface UserProfile {
  id: string;
  email: string;
  name: string;
  role: string;
  restaurant_id: string;
  two_factor_enabled: boolean;
  created_at: string;
}

interface Restaurant {
  id: string;
  name: string;
  subdomain: string;
  email?: string;
  phone?: string;
  address?: string;
  website?: string;
}

// Signed-in people may read only these columns of their own record. Asking for
// every column is refused by the database.
const PROFILE_COLUMNS =
  "id, email, name, role, restaurant_id, two_factor_enabled, created_at";

export function ProfileClient() {
  const t = useTranslations("owner.profile");
  const tCommon = useTranslations("common");

  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [restaurant, setRestaurant] = useState<Restaurant | null>(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [activeTab, setActiveTab] = useState("profile");

  const fetchUserData = async () => {
    try {
      setLoading(true);
      setFailed(false);
      const supabase = createClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("Not authenticated");
      }

      const { data: profileData, error: profileError } = await supabase
        .from("users")
        .select(PROFILE_COLUMNS)
        .eq("id", user.id)
        .single();

      if (profileError) {
        throw new Error("Failed to fetch user profile");
      }

      const { data: restaurantData, error: restaurantError } = await supabase
        .from("restaurants")
        .select("id, name, subdomain, email, phone, address, website")
        .eq("id", profileData.restaurant_id)
        .single();

      if (restaurantError) {
        throw new Error("Failed to fetch restaurant details");
      }

      setUserProfile(profileData);
      setRestaurant(restaurantData);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUserData();
  }, []);

  const handleProfileUpdate = (updatedProfile: Partial<UserProfile>) => {
    if (userProfile) {
      setUserProfile({ ...userProfile, ...updatedProfile });
      toast.success(t("profileUpdated"));
    }
  };

  const handlePasswordChanged = () => {
    toast.success(t("passwordChanged"));
  };

  const handleTwoFactorChanged = (enabled: boolean) => {
    if (userProfile) {
      setUserProfile({ ...userProfile, two_factor_enabled: enabled });
      toast.success(enabled ? t("twoFactorEnabled") : t("twoFactorDisabled"));
    }
  };

  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="flex items-center space-x-2">
          <div className="h-4 w-4 animate-spin rounded-full border-2 border-[#AB6E3C] border-t-transparent" />
          <span className="text-slate-600 dark:text-slate-400">
            {tCommon("loading")}
          </span>
        </div>
      </div>
    );
  }

  if (failed || !userProfile || !restaurant) {
    return (
      <div className="mx-auto max-w-2xl">
        <Card>
          <CardHeader>
            <CardTitle>{t("title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <p role="alert" className="flex items-center gap-2 text-sm">
              <AlertCircle
                className="h-4 w-4 shrink-0 text-red-500"
                aria-hidden="true"
              />
              {t("failedToLoad")}
            </p>
            <Button onClick={fetchUserData} className="min-h-11 w-full">
              {tCommon("retry")}
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          {t("title")}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          {t("subtitle")}
        </p>
      </div>

      <Card>
        <CardContent className="pt-6">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#AB6E3C]">
              <User className="h-7 w-7 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="truncate text-xl font-semibold text-slate-900 dark:text-slate-100">
                {userProfile.name || userProfile.email}
              </h2>
              <p className="text-slate-600 dark:text-slate-400">
                {t(`profileInfo.roles.${userProfile.role}`)} · {restaurant.name}
              </p>
              <p className="truncate text-sm text-slate-500 dark:text-slate-500">
                {userProfile.email}
              </p>
            </div>
            <div className="hidden flex-col space-y-2 sm:flex">
              <div className="flex items-center text-sm">
                <Shield className="mr-2 h-4 w-4" />
                <span
                  className={
                    userProfile.two_factor_enabled
                      ? "text-green-600"
                      : "text-orange-600"
                  }
                >
                  2FA{" "}
                  {userProfile.two_factor_enabled
                    ? t("enabled")
                    : t("disabled")}
                </span>
                {userProfile.two_factor_enabled ? (
                  <CheckCircle className="ml-1 h-4 w-4 text-green-600" />
                ) : (
                  <AlertCircle className="ml-1 h-4 w-4 text-orange-600" />
                )}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-3">
          <TabsTrigger
            value="profile"
            className="flex min-h-11 items-center gap-2"
          >
            <User className="h-4 w-4" />
            <span>{t("tabs.profile")}</span>
          </TabsTrigger>
          <TabsTrigger
            value="security"
            className="flex min-h-11 items-center gap-2"
          >
            <Lock className="h-4 w-4" />
            <span>{t("tabs.security")}</span>
          </TabsTrigger>
          <TabsTrigger
            value="authentication"
            className="flex min-h-11 items-center gap-2"
          >
            <Shield className="h-4 w-4" />
            <span>{t("tabs.authentication")}</span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="profile" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <User className="h-5 w-5" />
                {t("profileInfo.title")}
              </CardTitle>
              <CardDescription>{t("profileInfo.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileForm
                userProfile={userProfile}
                restaurant={restaurant}
                onUpdate={handleProfileUpdate}
              />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="security" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="h-5 w-5" />
                {t("security.title")}
              </CardTitle>
              <CardDescription>{t("security.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <PasswordChangeForm onPasswordChanged={handlePasswordChanged} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="authentication" className="space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="h-5 w-5" />
                {t("twoFactor.title")}
              </CardTitle>
              <CardDescription>{t("twoFactor.description")}</CardDescription>
            </CardHeader>
            <CardContent>
              <TwoFactorAuthForm
                currentStatus={userProfile.two_factor_enabled}
                onStatusChanged={handleTwoFactorChanged}
              />
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
