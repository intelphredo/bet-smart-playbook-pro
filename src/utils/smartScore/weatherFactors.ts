import { Match } from "@/types/sports";
import type { WeatherData, WeatherFactor, WeatherImpactResult, WEATHER_THRESHOLDS } from "@/types/weather";

/**
 * Calculate weather impact on a match using real weather data
 * Falls back to simulated data if real weather is not available
 */
export function calculateWeatherImpact(
  match: Match,
  weatherData?: WeatherData | null
): WeatherImpactResult {
  // Indoor sports have no weather impact
  if (['NBA', 'NHL'].includes(match.league)) {
    return {
      weatherImpact: 95,
      weatherFactors: [{
        key: 'indoor-sport',
        impact: 'positive',
        weight: 2,
        description: 'Indoor climate-controlled environment'
      }]
    };
  }

  // If we have real weather data, use it
  if (weatherData) {
    return calculateRealWeatherImpact(match, weatherData);
  }

  // No forecast loaded: stay neutral and list no weather factors
  return { weatherImpact: 80, weatherFactors: [] };
}

/**
 * Calculate impact from real weather data
 */
function calculateRealWeatherImpact(
  match: Match,
  weather: WeatherData
): WeatherImpactResult {
  let weatherImpact = 80;
  const weatherFactors: WeatherFactor[] = [];

  // League-specific calculations
  switch (match.league) {
    case 'MLB':
      return calculateMLBRealWeatherImpact(weather);
    case 'NFL':
      return calculateNFLRealWeatherImpact(weather);
    case 'SOCCER':
      return calculateSoccerRealWeatherImpact(weather);
    default:
      return calculateGenericWeatherImpact(weather);
  }
}

/**
 * MLB-specific weather impact with real data
 */
function calculateMLBRealWeatherImpact(weather: WeatherData): WeatherImpactResult {
  let weatherImpact = 80;
  const weatherFactors: WeatherFactor[] = [];

  // Wind is critical for baseball
  if (weather.windSpeed >= 20) {
    weatherImpact -= 25;
    weatherFactors.push({
      key: 'high-wind-mlb',
      impact: 'negative',
      weight: 9,
      description: `High winds (${weather.windSpeed} mph) significantly affecting fly balls and pitching`
    });
  } else if (weather.windSpeed >= 12) {
    weatherImpact -= 12;
    weatherFactors.push({
      key: 'moderate-wind-mlb',
      impact: 'negative',
      weight: 6,
      description: `Moderate winds (${weather.windSpeed} mph) affecting ball flight`
    });
  }

  // Rain causes delays/postponements in MLB
  if (weather.condition === 'rain' || weather.condition === 'thunderstorm') {
    weatherImpact -= 30;
    weatherFactors.push({
      key: 'rain-mlb',
      impact: 'negative',
      weight: 10,
      description: 'Rain affecting grip, field conditions, potential delays'
    });
  } else if (weather.condition === 'drizzle') {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'drizzle-mlb',
      impact: 'negative',
      weight: 7,
      description: 'Light rain affecting pitching grip and ball handling'
    });
  }

  // Temperature effects
  if (weather.temperature < 40) {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'cold-mlb',
      impact: 'negative',
      weight: 7,
      description: `Cold conditions (${weather.temperature}°F) affecting bat speed and ball travel`
    });
  } else if (weather.temperature > 90) {
    weatherImpact -= 10;
    weatherFactors.push({
      key: 'heat-mlb',
      impact: 'negative',
      weight: 5,
      description: `Hot conditions (${weather.temperature}°F) affecting player stamina`
    });
  }

  // Humidity affects ball travel
  if (weather.humidity > 80) {
    weatherImpact -= 5;
    weatherFactors.push({
      key: 'humidity-mlb',
      impact: 'negative',
      weight: 3,
      description: 'High humidity reducing ball carry distance'
    });
  }

  // If conditions are good
  if (weatherFactors.length === 0) {
    weatherFactors.push({
      key: 'favorable-mlb',
      impact: 'positive',
      weight: 5,
      description: `Ideal baseball weather: ${weather.temperature}°F, ${weather.conditionDescription}`
    });
  }

  return { weatherImpact: Math.max(0, weatherImpact), weatherFactors, weatherData: weather };
}

/**
 * NFL-specific weather impact with real data
 */
function calculateNFLRealWeatherImpact(weather: WeatherData): WeatherImpactResult {
  let weatherImpact = 80;
  const weatherFactors: WeatherFactor[] = [];

  // Snow has major impact on NFL
  if (weather.condition === 'snow') {
    weatherImpact -= 30;
    weatherFactors.push({
      key: 'snow-nfl',
      impact: 'negative',
      weight: 10,
      description: 'Snow affecting footing, passing game, and field conditions'
    });
  }

  // Rain affects ball handling
  if (weather.condition === 'rain' || weather.condition === 'thunderstorm') {
    weatherImpact -= 20;
    weatherFactors.push({
      key: 'rain-nfl',
      impact: 'negative',
      weight: 8,
      description: 'Rain affecting ball handling, footing, and passing accuracy'
    });
  }

  // Wind is critical for passing and kicking
  if (weather.windSpeed >= 25) {
    weatherImpact -= 25;
    weatherFactors.push({
      key: 'high-wind-nfl',
      impact: 'negative',
      weight: 9,
      description: `Strong winds (${weather.windSpeed} mph) severely impacting passing and kicking games`
    });
  } else if (weather.windSpeed >= 15) {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'moderate-wind-nfl',
      impact: 'negative',
      weight: 7,
      description: `Moderate winds (${weather.windSpeed} mph) affecting deep passes and field goals`
    });
  }

  // Extreme cold
  if (weather.temperature < 32) {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'freezing-nfl',
      impact: 'negative',
      weight: 8,
      description: `Freezing conditions (${weather.temperature}°F) affecting grip and player comfort`
    });
  } else if (weather.temperature < 40) {
    weatherImpact -= 8;
    weatherFactors.push({
      key: 'cold-nfl',
      impact: 'negative',
      weight: 5,
      description: `Cold weather (${weather.temperature}°F) impacting ball handling`
    });
  }

  // If conditions are good
  if (weatherFactors.length === 0) {
    weatherFactors.push({
      key: 'favorable-nfl',
      impact: 'positive',
      weight: 5,
      description: `Good football weather: ${weather.temperature}°F, ${weather.conditionDescription}`
    });
  }

  return { weatherImpact: Math.max(0, weatherImpact), weatherFactors, weatherData: weather };
}

/**
 * Soccer-specific weather impact with real data
 */
function calculateSoccerRealWeatherImpact(weather: WeatherData): WeatherImpactResult {
  let weatherImpact = 80;
  const weatherFactors: WeatherFactor[] = [];

  // Heavy rain affects passing and control
  if (weather.condition === 'rain' || weather.condition === 'thunderstorm') {
    weatherImpact -= 20;
    weatherFactors.push({
      key: 'rain-soccer',
      impact: 'negative',
      weight: 8,
      description: 'Rain affecting field conditions and ball control'
    });
  }

  // Snow
  if (weather.condition === 'snow') {
    weatherImpact -= 25;
    weatherFactors.push({
      key: 'snow-soccer',
      impact: 'negative',
      weight: 9,
      description: 'Snow affecting visibility and field conditions'
    });
  }

  // High winds affect crossing and long balls
  if (weather.windSpeed >= 30) {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'high-wind-soccer',
      impact: 'negative',
      weight: 7,
      description: `Strong winds (${weather.windSpeed} mph) affecting crosses and long balls`
    });
  } else if (weather.windSpeed >= 20) {
    weatherImpact -= 8;
    weatherFactors.push({
      key: 'moderate-wind-soccer',
      impact: 'negative',
      weight: 5,
      description: `Moderate winds affecting aerial play`
    });
  }

  // Temperature effects
  if (weather.temperature < 35) {
    weatherImpact -= 10;
    weatherFactors.push({
      key: 'cold-soccer',
      impact: 'negative',
      weight: 5,
      description: `Cold conditions (${weather.temperature}°F) affecting player performance`
    });
  } else if (weather.temperature > 85) {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'heat-soccer',
      impact: 'negative',
      weight: 7,
      description: `Hot conditions (${weather.temperature}°F) affecting stamina and performance`
    });
  }

  // If conditions are good
  if (weatherFactors.length === 0) {
    weatherFactors.push({
      key: 'favorable-soccer',
      impact: 'positive',
      weight: 5,
      description: `Good playing conditions: ${weather.temperature}°F, ${weather.conditionDescription}`
    });
  }

  return { weatherImpact: Math.max(0, weatherImpact), weatherFactors, weatherData: weather };
}

/**
 * Generic weather impact for other outdoor sports
 */
function calculateGenericWeatherImpact(weather: WeatherData): WeatherImpactResult {
  let weatherImpact = 80;
  const weatherFactors: WeatherFactor[] = [];

  if (weather.condition === 'rain' || weather.condition === 'thunderstorm') {
    weatherImpact -= 20;
    weatherFactors.push({
      key: 'rain-generic',
      impact: 'negative',
      weight: 7,
      description: 'Rain affecting playing conditions'
    });
  }

  if (weather.condition === 'snow') {
    weatherImpact -= 25;
    weatherFactors.push({
      key: 'snow-generic',
      impact: 'negative',
      weight: 8,
      description: 'Snow affecting playing conditions'
    });
  }

  if (weather.windSpeed >= 20) {
    weatherImpact -= 15;
    weatherFactors.push({
      key: 'wind-generic',
      impact: 'negative',
      weight: 6,
      description: `High winds (${weather.windSpeed} mph)`
    });
  }

  if (weatherFactors.length === 0) {
    weatherFactors.push({
      key: 'favorable-generic',
      impact: 'positive',
      weight: 3,
      description: 'Favorable playing conditions'
    });
  }

  return { weatherImpact: Math.max(0, weatherImpact), weatherFactors, weatherData: weather };
}
