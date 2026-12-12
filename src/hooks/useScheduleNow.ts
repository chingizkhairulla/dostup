import { useEffect, useState } from "react";

export function useScheduleNow() {
  const [minute, setMinute] = useState(() => Math.floor(Date.now() / 60000));
  useEffect(() => {
    let timeout: ReturnType<typeof setTimeout>;
    function tick() {
      const now = Date.now();
      setMinute(Math.floor(now / 60000));
      timeout = setTimeout(tick, 60000 - now % 60000);
    }
    tick();
    return () => clearTimeout(timeout);
  }, []);
  return minute;
}
