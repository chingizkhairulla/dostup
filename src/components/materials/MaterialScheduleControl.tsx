import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { ru, kk } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Switch } from '@/components/ui/switch';
import { useLanguage } from '@/contexts/LanguageContext';
import { localMaterialDateTime } from '@/lib/materialDraft';

interface Props {
  enabled: boolean;
  value: string;
  onChange: (enabled: boolean, value: string) => void;
  label?: string;
}

export default function MaterialScheduleControl({ enabled, value, onChange, label = 'Запланировать добавление' }: Props) {
  const { language } = useLanguage();
  const [calendarOpen, setCalendarOpen] = useState(false);
  const parsed = value ? new Date(value) : null;
  const selected = parsed && Number.isFinite(parsed.getTime()) ? parsed : undefined;

  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" />{label}</span>
        <Switch checked={enabled} onCheckedChange={checked => onChange(checked, value || localMaterialDateTime())} />
      </label>
      {enabled && (
        <div className="flex items-center gap-2 whitespace-nowrap rounded-lg bg-muted/50 p-2 text-xs sm:text-sm">
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <span>День:</span>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" aria-label="День добавления" className="h-8 min-h-0 flex-1 px-2 text-xs">
                {selected?.toLocaleDateString('ru-RU') || 'Выбрать'}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-0" aria-label="День добавления">
              <Calendar mode="single" locale={language === 'kk' ? kk : ru} selected={selected} defaultMonth={selected}
                onSelect={date => {
                  if (!date) return;
                  const next = localMaterialDateTime(date).slice(0, 10);
                  onChange(true, next + 'T' + (value.slice(11, 16) || localMaterialDateTime().slice(11, 16)));
                  setCalendarOpen(false);
                }} />
            </PopoverContent>
          </Popover>
          <label className="flex min-w-0 items-center gap-2">
            Время:
            <Input type="time" aria-label="Время добавления" className="h-8 w-[6rem] min-w-0 px-1.5 text-xs"
              value={value.slice(11, 16)}
              onClick={event => event.currentTarget.showPicker?.()}
              onChange={event => onChange(true, (value || localMaterialDateTime()).slice(0, 10) + 'T' + event.target.value)} />
          </label>
        </div>
      )}
    </div>
  );
}
