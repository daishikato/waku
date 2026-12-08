import { setServerCallback } from 'react-server-dom-parcel/client.browser';
import { callServerRsc } from '../../minimal/client-runtime.js';

setServerCallback(callServerRsc);
