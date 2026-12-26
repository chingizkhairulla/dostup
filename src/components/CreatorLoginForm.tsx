import { COOKIE_LOGIN_HEADER, FUNCTIONS_URL } from "@/lib/functionsApi";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useLanguage } from "@/contexts/LanguageContext";

import { Loader2, ArrowLeft, Eye, EyeOff, User } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

interface CreatorLoginFormProps {
  onBack: () => void;
}

const CreatorLoginForm = ({ onBack }: CreatorLoginFormProps) => {
  const navigate = useNavigate();
  const { t } = useLanguage();
  
  // Загружаем последнее имя как подсказку
  const lastCreatorName = localStorage.getItem("creator_last_name") || "";
  
  const [creatorName, setCreatorName] = useState("");
  const [creatorPassword, setCreatorPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showLoginForm, setShowLoginForm] = useState(!lastCreatorName);
  const [errors, setErrors] = useState<{ name?: string; password?: string }>({});

  const validateFields = () => {
    const newErrors: { name?: string; password?: string } = {};
    
    if (creatorName.trim().length < 2) {
      newErrors.name = t("minNameLength");
    }
    if (creatorPassword.length < 4) {
      newErrors.password = t("minPasswordLength");
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const validatePasswordOnly = () => {
    const newErrors: { name?: string; password?: string } = {};
    
    if (creatorPassword.length < 4) {
      newErrors.password = t("minPasswordLength");
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const verifyPasswordViaEdgeFunction = async (password: string, name: string): Promise<boolean> => {
    try {
      const url = `${FUNCTIONS_URL}/verify-creator-password`;
      const anonKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
      const resp = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: anonKey,
          Authorization: `Bearer ${anonKey}`,
          ...COOKIE_LOGIN_HEADER,
        },
        body: JSON.stringify({ password, creatorName: name }),
      });

      if (!resp.ok) {
        return false;
      }

      const data = await resp.json();
      if (data?.success) {
        // Store session token for future validation
        if (data.token) {
          localStorage.setItem("creator_token", data.token);
        }
        if (data.accountType) {
          localStorage.setItem("creator_account_type", data.accountType);
        }
        return true;
      }

      return false;
    } catch (err) {
      return false;
    }
  };

  const redirectAfterLogin = () => {
    const type = localStorage.getItem("creator_account_type");
    navigate(type === "online_school" ? "/school" : "/creator");
  };

  const handleCreatorLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validateFields()) {
      return;
    }
    
    setIsSubmitting(true);

    // Verify password via secure edge function
    const isValid = await verifyPasswordViaEdgeFunction(creatorPassword, creatorName.trim());

    if (!isValid) {
      toast.error(t("invalidPassword"));
      setIsSubmitting(false);
      return;
    }

    // Store creator name in localStorage
    localStorage.setItem("creator_name", creatorName.trim());
    localStorage.setItem("creator_last_name", creatorName.trim());
    redirectAfterLogin();
    setIsSubmitting(false);
  };

  const handleLoginAsLastCreator = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (!validatePasswordOnly()) {
      return;
    }
    
    setIsSubmitting(true);

    // Verify password via secure edge function
    const isValid = await verifyPasswordViaEdgeFunction(creatorPassword, lastCreatorName);

    if (!isValid) {
      toast.error(t("invalidPassword"));
      setIsSubmitting(false);
      return;
    }

    // Store creator name in localStorage
    localStorage.setItem("creator_name", lastCreatorName);
    redirectAfterLogin();
    setIsSubmitting(false);
  };

  const isFormValid = creatorName.trim().length >= 2 && creatorPassword.length >= 4;
  const isPasswordValid = creatorPassword.length >= 4;

  // Показываем опцию войти как предыдущий создатель
  const showLastCreatorOption = lastCreatorName && !showLoginForm;

  return (
    <div className="min-h-screen bg-gradient-hero flex flex-col">



      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <Card className="w-full max-w-md animate-fade-in">
          <CardHeader className="pb-2">
            <div className="grid grid-cols-[auto_1fr_auto] items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                className="px-2 -ml-2"
                onClick={onBack}
                aria-label={t("back")}
              >
                <ArrowLeft className="w-4 h-4" />
                <span className="hidden sm:inline ml-1">{t("back")}</span>
              </Button>
              <CardTitle className="text-xl sm:text-2xl font-bold text-center truncate">{t("courseCreator")}</CardTitle>
              <span className="w-8 sm:w-16" aria-hidden />
            </div>
          </CardHeader>
          <CardContent>
            {showLastCreatorOption ? (
              // Показываем опцию войти как предыдущий создатель
              <div className="space-y-4">
                <div className="flex items-center gap-3 p-4 bg-muted rounded-lg">
                  <User className="w-8 h-8 text-primary" />
                  <div>
                    <p className="text-sm text-muted-foreground">{t("continueAs")}</p>
                    <p className="font-semibold">{lastCreatorName}</p>
                  </div>
                </div>

                <form onSubmit={handleLoginAsLastCreator} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="creatorPasswordQuick">{t("password")}</Label>
                    <div className="relative">
                      <Input
                        id="creatorPasswordQuick"
                        type={showPassword ? "text" : "password"}
                        placeholder={t("enterPassword")}
                        value={creatorPassword}
                        onChange={(e) => {
                          setCreatorPassword(e.target.value);
                          if (errors.password) setErrors(prev => ({ ...prev, password: undefined }));
                        }}
                        required
                        className={`h-12 pr-10 ${errors.password ? "border-destructive" : ""}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-12 px-3"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                    {errors.password && (
                      <p className="text-sm text-destructive">{errors.password}</p>
                    )}
                  </div>

                  <Button 
                    type="submit" 
                    variant="cta" 
                    size="lg" 
                    className="w-full"
                    disabled={isSubmitting || !isPasswordValid}
                  >
                    {isSubmitting ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t("processing")}
                      </span>
                    ) : (
                      t("login")
                    )}
                  </Button>
                </form>

                <div className="relative my-4">
                  <div className="absolute inset-0 flex items-center">
                    <span className="w-full border-t" />
                  </div>
                  <div className="relative flex justify-center text-xs uppercase">
                    <span className="bg-card px-2 text-muted-foreground">
                      {t("orRegisterNew")}
                    </span>
                  </div>
                </div>

                <Button
                  variant="outline"
                  className="w-full"
                  onClick={() => setShowLoginForm(true)}
                >
                  {t("continue")}
                </Button>
              </div>
            ) : (
              // Показываем полную форму входа
              <>
                {/* Кнопка Назад - если есть последний создатель */}
                {lastCreatorName && (
                  <Button
                    variant="ghost"
                    className="mb-4 -ml-2"
                    onClick={() => {
                      setShowLoginForm(false);
                      setCreatorPassword("");
                      setErrors({});
                    }}
                  >
                    <ArrowLeft className="w-4 h-4 mr-2" />
                    {t("back")}
                  </Button>
                )}
                
                <form onSubmit={handleCreatorLogin} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="creatorName">{t("creatorNameLabel")}</Label>
                    <Input
                      id="creatorName"
                      type="text"
                      placeholder={t("creatorNamePlaceholder")}
                      value={creatorName}
                      onChange={(e) => {
                        setCreatorName(e.target.value);
                        if (errors.name) setErrors(prev => ({ ...prev, name: undefined }));
                      }}
                      required
                      className={`h-12 ${errors.name ? "border-destructive" : ""}`}
                    />
                    {errors.name && (
                      <p className="text-sm text-destructive">{errors.name}</p>
                    )}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="creatorPassword">{t("password")}</Label>
                    <div className="relative">
                      <Input
                        id="creatorPassword"
                        type={showPassword ? "text" : "password"}
                        placeholder={t("enterPassword")}
                        value={creatorPassword}
                        onChange={(e) => {
                          setCreatorPassword(e.target.value);
                          if (errors.password) setErrors(prev => ({ ...prev, password: undefined }));
                        }}
                        required
                        className={`h-12 pr-10 ${errors.password ? "border-destructive" : ""}`}
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="absolute right-0 top-0 h-12 px-3"
                        onClick={() => setShowPassword(!showPassword)}
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </Button>
                    </div>
                    {errors.password && (
                      <p className="text-sm text-destructive">{errors.password}</p>
                    )}
                  </div>

                  <Button 
                    type="submit" 
                    variant="cta" 
                    size="lg" 
                    className="w-full mt-6"
                    disabled={isSubmitting || !isFormValid}
                  >
                    {isSubmitting ? (
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin" />
                        {t("processing")}
                      </span>
                    ) : (
                      t("login")
                    )}
                  </Button>
                </form>
              </>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
};

export default CreatorLoginForm;