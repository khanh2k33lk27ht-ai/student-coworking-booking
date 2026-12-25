// Illustrations drawn for this project (frontend/src/assets/spaces). They show the room type,
// not a photo of any real HUST room, and are labelled "Ảnh minh họa" wherever they appear.
import silent from '../../assets/spaces/silent.svg';
import group from '../../assets/spaces/group.svg';
import open from '../../assets/spaces/open.svg';
import computer from '../../assets/spaces/computer.svg';
import windowView from '../../assets/spaces/window.svg';
import focus from '../../assets/spaces/focus.svg';
import general from '../../assets/spaces/general.svg';
import { spaceTypeMeta } from './utils.js';

const IMAGES = { silent, group, open, computer, window: windowView, focus, general };

export const spaceImage = (spaceType) => IMAGES[spaceTypeMeta(spaceType).image] || general;
