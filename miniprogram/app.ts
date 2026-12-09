import { seedDemoIfNeeded } from './services/storage';

App<IAppOption>({
  globalData: {
    version: '1.0.0',
  },
  onLaunch() {
    seedDemoIfNeeded();
  },
});
