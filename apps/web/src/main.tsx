import '@viq/app/styles.css';
import { mountApp } from '@viq/app';
import { createWebPlatform } from '@viq/platform';

void mountApp(document.getElementById('root')!, createWebPlatform());
