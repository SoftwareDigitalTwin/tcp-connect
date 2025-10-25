const axios = require('axios');
require('dotenv').config();

// Configuración de la API
const API_BASE_URL = process.env.API_BASE_URL || 'https://api.ejemplo.com';
const HTTP_TIMEOUT = parseInt(process.env.HTTP_TIMEOUT) || 5000;
const LOGIN_EMAIL = process.env.LOGIN_EMAIL || '';
const LOGIN_PASSWORD = process.env.LOGIN_PASSWORD || '';

// Cache del token de autenticación
let authToken = null;
let tokenExpiration = null;

/**
 * Realiza el login y obtiene el token de autenticación
 * @returns {Promise<Object>} - Resultado del login con el token
 */
async function login() {
  try {
    console.log('[AUTH] Iniciando autenticación...');

    if (!LOGIN_EMAIL || !LOGIN_PASSWORD) {
      throw new Error('Credenciales de login no configuradas en .env');
    }

    const response = await axios({
      method: 'POST',
      url: `${API_BASE_URL}/settings/loginUser`,
      headers: {
        'Content-Type': 'application/json'
      },
      data: {
        email: LOGIN_EMAIL,
        password: LOGIN_PASSWORD
      },
      timeout: HTTP_TIMEOUT
    });

    if (!response.data.isValid) {
      throw new Error('Credenciales inválidas');
    }

    const { tokenAuth, userData } = response.data;

    // Guarda el token en el cache
    authToken = tokenAuth;

    // Calcula la expiración del token (JWT tiene exp en el payload)
    // Por defecto, asumimos que expira en 30 días (según el token de ejemplo)
    // pero lo renovaremos cada 23 horas para estar seguros
    tokenExpiration = Date.now() + (23 * 60 * 60 * 1000); // 23 horas

    console.log('[AUTH] Autenticación exitosa');
    console.log('[AUTH] Usuario:', userData.name);
    console.log('[AUTH] ID Usuario:', userData.idUser);
    console.log('[AUTH] Token válido hasta:', new Date(tokenExpiration).toISOString());

    return {
      success: true,
      token: tokenAuth,
      userData
    };

  } catch (error) {
    console.error('[AUTH] Error en autenticación:', error.message);

    if (error.response) {
      return {
        success: false,
        error: `Login falló: ${error.response.status} - ${error.response.statusText}`,
        details: error.response.data
      };
    }

    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Obtiene un token válido (usa el cache o hace login si es necesario)
 * @returns {Promise<string>} - Token de autenticación
 */
async function getValidToken() {
  // Si no hay token o está expirado, hace login
  if (!authToken || !tokenExpiration || Date.now() >= tokenExpiration) {
    console.log('[AUTH] Token no disponible o expirado, obteniendo nuevo token...');
    const loginResult = await login();

    if (!loginResult.success) {
      throw new Error(`Error al obtener token: ${loginResult.error}`);
    }

    return loginResult.token;
  }

  console.log('[AUTH] Usando token en cache');
  return authToken;
}

/**
 * Envía los datos del twin al endpoint de lecturas
 * @param {Object} twinData - Datos del twin {idTwin, sensors, unixTime, idWarehouse}
 * @returns {Promise<Object>} - Resultado de la operación
 */
async function sendTwinData(twinData) {
  try {
    console.log('[HTTP] Preparando envío de datos del twin...');

    // Valida que los datos requeridos estén presentes
    const requiredFields = ['idTwin', 'sensors', 'unixTime', 'idWarehouse'];
    const missingFields = requiredFields.filter(field => !twinData[field]);

    if (missingFields.length > 0) {
      throw new Error(`Campos requeridos faltantes: ${missingFields.join(', ')}`);
    }

    // Obtiene un token válido
    const token = await getValidToken();

    console.log('[HTTP] Enviando a:',`${API_BASE_URL}/processes/v2/lectures/twin`);
    console.log('[HTTP] Datos:', JSON.stringify(twinData, null, 2));

    // Configura la petición HTTP
    const config = {
      method: 'POST',
      url: `${API_BASE_URL}/processes/v2/lectures/twin`,
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      data: twinData,
      timeout: HTTP_TIMEOUT
    };

    // Realiza la petición
    const response = await axios(config);

    console.log('[HTTP] Respuesta exitosa:', response.status);

    return {
      success: true,
      status: response.status,
      data: response.data
    };

  } catch (error) {
    // Si el error es por token inválido (401), intenta renovar el token
    if (error.response && error.response.status === 401) {
      console.log('[HTTP] Token inválido, renovando...');

      // Invalida el token actual
      authToken = null;
      tokenExpiration = null;

      try {
        // Intenta una vez más con un nuevo token
        const newToken = await getValidToken();

        const retryConfig = {
          method: 'POST',
          url: `${API_BASE_URL}/processes/v2/lectures/twin`,
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${newToken}`
          },
          data: twinData,
          timeout: HTTP_TIMEOUT
        };

        const retryResponse = await axios(retryConfig);

        console.log('[HTTP] Respuesta exitosa tras renovar token:', retryResponse.status);

        return {
          success: true,
          status: retryResponse.status,
          data: retryResponse.data
        };

      } catch (retryError) {
        console.error('[HTTP] Error incluso después de renovar token:', retryError.message);
        return handleHttpError(retryError);
      }
    }

    return handleHttpError(error);
  }
}

/**
 * Maneja los errores HTTP de forma centralizada
 * @param {Error} error - Error de axios
 * @returns {Object} - Objeto de error formateado
 */
function handleHttpError(error) {
  if (error.response) {
    // El servidor respondió con un código de estado fuera del rango 2xx
    console.error('[HTTP] Error en respuesta del servidor:', error.response.status);
    return {
      success: false,
      error: `HTTP ${error.response.status}: ${error.response.statusText}`,
      details: error.response.data
    };
  } else if (error.request) {
    // La petición se hizo pero no hubo respuesta
    console.error('[HTTP] No se recibió respuesta del servidor');
    return {
      success: false,
      error: 'No se recibió respuesta del servidor (timeout o conexión rechazada)'
    };
  } else {
    // Error al configurar la petición
    console.error('[HTTP] Error:', error.message);
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Fuerza un nuevo login (útil para testing o recuperación de errores)
 */
async function forceLogin() {
  authToken = null;
  tokenExpiration = null;
  return await login();
}

module.exports = {
  sendTwinData,
  login,
  forceLogin,
  getValidToken
};
