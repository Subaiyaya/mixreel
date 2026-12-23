import './ui/style.css';
import { installPaper } from './stage/paper';
import { boot } from './ui/app';

installPaper(document.documentElement);
boot();
