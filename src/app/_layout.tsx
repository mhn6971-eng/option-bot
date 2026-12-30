import { Slot } from 'expo-router';
import { AppProvider } from '@/shared/domain/store';
import { Shell } from '@/shared/components/Shell';
import '@/theme/fonts.css';
import '@/theme/base.css';
import '@/theme/home.css';
import '@/theme/screens.css';
import '@/theme/option-strategies.css';
import '@/theme/opportunities.css';
import '@/theme/expert.css';
import '@/theme/responsive.css';

export default function Layout() {
  return (
    <AppProvider>
      <Shell>
        <Slot />
      </Shell>
    </AppProvider>
  );
}
