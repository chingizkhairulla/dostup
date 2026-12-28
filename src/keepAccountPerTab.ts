// Imported first in main.tsx: other modules read the account while they load.
import { keepAccountPerTab } from "@/lib/tabAccount";

keepAccountPerTab();
