uniform mat4 modelMatrix;
uniform sampler2D ground;
uniform sampler2D relief;
uniform sampler2D clouds;
uniform sampler2D lights;
uniform vec3 sun;
uniform float time;
uniform bool showAir;
uniform bool showClouds;
uniform bool showLights;
varying vec2 mapUV;
varying vec3 point;
varying vec3 localNormal;

// Distance from the surface to a spherical layer along the given ray.
float shellDistance(float cosine, float height) {
  return sqrt(cosine * cosine + height * (2.0 + height)) - cosine;
}

float cloudCover(vec2 uv) {
  return smoothstep(0.035, 0.91, texture2D(clouds, uv).r);
}

void main() {
  vec3 n = normalize(point);
  vec3 view = normalize(cameraPosition - point);
  vec3 east = normalize(mat3(modelMatrix) * vec3(localNormal.z, 0.0, -localNormal.x));
  vec3 north = cross(n, east);
  float mu = max(dot(n, view), 0.0);
  float elevation = dot(n, sun);
  float day = smoothstep(-0.14, 0.30, elevation);

  vec3 terrain = texture2D(relief, mapUV).rgb;
  float ocean = terrain.b;
  vec2 slope = (terrain.rg * 255.0 - 128.0) / 127.0;
  vec3 normal = normalize(n + (east * slope.x + north * slope.y) * 2.6);
  float diffuse = max(dot(normal, sun), 0.0);

  // Local tangent displacements in equirectangular coordinates. Leave U
  // unwrapped so texture filtering stays continuous across the dateline.
  vec2 scale = vec2(0.159155 / max(length(localNormal.xz), 0.12), 0.31831);
  vec2 toSun = vec2(dot(east, sun), dot(north, sun)) * scale;
  vec2 toEye = vec2(dot(east, view), dot(north, view)) * scale;
  float low = 0.0, high = 0.0, shadow = 0.0, shading = 0.0;
  if (showClouds) {
    vec2 lower = mapUV - vec2(0.00021 * time, 0.0);
    vec2 upper = vec2(mapUV.x - 0.32 - 0.00051 * time, 1.0 - mapUV.y);
    float sunCos = max(elevation, 0.04);
    vec2 base = lower + toEye * shellDistance(mu, 0.0016);
    low = cloudCover(base);
    shading = cloudCover(base + toSun * 0.0035) - low;
    high = cloudCover(upper + toEye * vec2(1.0,-1.0) * shellDistance(mu, 0.0034));
    float projected = cloudCover(lower + toSun * shellDistance(sunCos, 0.0016));
    float veil = cloudCover(upper + toSun * vec2(1.0,-1.0) * shellDistance(sunCos, 0.0034));
    shadow = 0.71 * projected + 0.13 * veil;

    // Switch to a planar weather patch where longitude converges.
    float cap = smoothstep(0.957, 0.997, abs(localNormal.y));
    vec2 polar = vec2(0.42 - 0.00026 * time, 0.25) + localNormal.xz * vec2(0.19, 0.38);
    float frost = cloudCover(polar);
    low = mix(low, frost, cap);
    high *= 1.0 - cap;
    shading *= 1.0 - cap;
    shadow = mix(shadow, 0.5 * frost, cap);
  }

  vec3 albedo = texture2D(ground, mapUV).rgb;
  albedo *= mix(vec3(0.81, 0.78, 0.72), vec3(0.11, 0.50, 0.53), ocean);
  vec3 sunlight = mix(vec3(1.0, 0.58, 0.34), vec3(1.04, 1.0, 0.98), smoothstep(-0.05, 0.23, elevation));
  vec3 direct = sunlight * (1.09 * diffuse + 0.03 * day) * (1.0 - shadow);
  vec3 ambient = vec3(0.018, 0.045, 0.088) * (0.18 + 0.82 * day);
  vec3 color = albedo * (direct + ambient);

  // Broad sea reflection and a tighter solar glint. Land stays matte.
  float reflection = max(dot(reflect(-sun, n), view), 0.0);
  float glint = 0.11 * pow(reflection, 12.0) + 0.49 * pow(reflection, 116.0);
  color += sunlight * glint * ocean * day * (1.0 - shadow);

  float coverage = 1.0 - (1.0 - low * 0.98) * (1.0 - high * 0.18);
  if (showLights) {
    float glow = texture2D(lights, mapUV).r;
    float lamp = glow * smoothstep(0.065, 0.17, glow);
    float night = 1.0 - smoothstep(-0.17, 0.065, elevation);
    vec3 cities = mix(vec3(1.0, 0.39, 0.089), vec3(1.0, 0.77, 0.45), lamp);
    float halo = max(texture2D(lights, mapUV, 2.4).r - 0.085, 0.0);
    color += cities * (lamp * (0.48 + 2.4 * lamp) + 0.19 * halo) * night * (1.0 + 1.2 * coverage);
  }

  float cloudSun = smoothstep(-0.10, 0.14, elevation);
  vec3 cloudLight = sunlight * (0.14 + 0.94 * sqrt(max(elevation, 0.0))) * cloudSun;
  cloudLight *= clamp(1.0 - 0.62 * shading, 0.36, 1.11);
  cloudLight += vec3(0.003, 0.007, 0.015) + day * vec3(0.016, 0.049, 0.087);
  color = mix(color, cloudLight, coverage);

  if (showAir) {
    // Slant optical thickness increases toward grazing views. The finite
    // scale height limits the path length at the geometric horizon.
    float mass = inversesqrt(mu * mu + 0.0015);
    vec3 transmission = exp(-vec3(0.019, 0.046, 0.095) * mass);
    float twilight = smoothstep(-0.22, 0.38, elevation);
    float angle = dot(-view, sun);
    float rayleigh = 0.75 * (1.0 + angle * angle);
    float mie = 0.19 / pow(max(1.0 - 0.80 * angle, 0.20), 1.5);
    float rim = pow(max(1.0 - mu, 0.0), 2.7);
    vec3 scatter = vec3(0.14, 0.50, 1.0) * rayleigh * (0.40 + 2.45 * rim);
    scatter += vec3(0.46, 0.63, 0.89) * mie * (0.06 + rim);
    color = color * transmission + scatter * (1.0 - transmission) * twilight;
    color += vec3(0.32, 0.65, 0.81) * rim * rim * twilight;
    color += vec3(0.0011, 0.004, 0.009) * rim;
  }
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
