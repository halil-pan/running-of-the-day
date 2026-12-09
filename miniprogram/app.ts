import { seedDemoIfNeeded } from './services/storage';

App<IAppOption>({
  globalData: {
    version: '0.2.0',
  },
  onLaunch() {
    seedDemoIfNeeded();
  },
});
