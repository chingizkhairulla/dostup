import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import { enGB, kk, ru } from 'date-fns/locale';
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

const labels = {
  ru: { schedule: 'Запланировать добавление', day: 'День', time: 'Время', hours: 'Часы', minutes: 'Минуты', dateLocale: ru },
  kk: { schedule: 'Қосуды жоспарлау', day: 'Күн', time: 'Уақыт', hours: 'Сағат', minutes: 'Минут', dateLocale: kk },
  en: { schedule: 'Schedule addition', day: 'Day', time: 'Time', hours: 'Hours', minutes: 'Minutes', dateLocale: enGB },
};

export default function MaterialScheduleControl({ enabled, value, onChange, label }: Props) {
  const { language } = useLanguage();
  const words = labels[language];
  const [openField, setOpenField] = useState<'day' | 'time' | null>(null);
  const dateTime = value || localMaterialDateTime();
  const [day, time] = dateTime.split('T');
  const selected = new Date(day + 'T00:00');
  const [hours, minutes] = time.split(':');
  const fields = [
    { label: words.hours, value: hours, max: 23 },
    { label: words.minutes, value: minutes, max: 59 },
  ];

  return (
    <div className="space-y-2 text-sm">
      <label className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-primary" />{label ?? words.schedule}</span>
        <Switch checked={enabled} onCheckedChange={checked => {
          setOpenField(null);
          onChange(checked, dateTime);
        }} />
      </label>
      {enabled && (
        <div className="flex items-center gap-1.5 whitespace-nowrap rounded-lg bg-muted/50 p-2 text-xs sm:gap-2 sm:text-sm">
          <span>{words.day}</span>
          <Popover open={openField === 'day'} onOpenChange={open => setOpenField(open ? 'day' : null)}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" aria-label={words.day} className="h-8 min-h-0 px-2 text-xs">
                {selected.toLocaleDateString(words.dateLocale.code)}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-auto p-0" aria-label={words.day}>
              <Calendar mode="single" required locale={words.dateLocale} showOutsideDays={false}
                selected={selected} defaultMonth={selected} classNames={{ day_today: '' }}
                onDayClick={date => {
                  onChange(true, localMaterialDateTime(date).slice(0, 10) + 'T' + time);
                  setOpenField(null);
                }} />
            </PopoverContent>
          </Popover>
          <span>{words.time}</span>
          <Popover open={openField === 'time'} onOpenChange={open => setOpenField(open ? 'time' : null)}>
            <PopoverTrigger asChild>
              <Button type="button" variant="outline" aria-label={words.time} className="h-8 min-h-0 px-2 text-xs tabular-nums">
                {time}
              </Button>
            </PopoverTrigger>
            <PopoverContent align="start" className="flex w-auto items-center gap-1 p-2" aria-label={words.time}>
              {fields.map((field, index) => (
                <Input key={field.label} type="number" inputMode="numeric" min={0} max={field.max} step={1}
                  aria-label={field.label} defaultValue={field.value} className="h-8 w-16 px-2 tabular-nums"
                  onFocus={event => event.currentTarget.select()}
                  onChange={event => {
                    const number = event.currentTarget.valueAsNumber;
                    if (!Number.isInteger(number) || number < 0 || number > field.max) return;
                    const part = String(number).padStart(2, '0');
                    onChange(true, day + 'T' + (index === 0 ? `${part}:${minutes}` : `${hours}:${part}`));
                  }}
                  onBlur={event => { event.currentTarget.value = field.value; }} />
              ))}
            </PopoverContent>
          </Popover>
        </div>
      )}
    </div>
  );
}
