uniform vec3 sun;
varying vec3 point;

void main() {
  // The back of the shell is depth-tested against the solid Earth.
  // Integrate an exponential atmosphere along the tangent to the globe.
  vec3 ray = normalize(point - cameraPosition);
  vec3 tangent = cameraPosition - dot(cameraPosition, ray) * ray;
  float altitude = max(length(tangent) - 1.0, 0.0);
  float light = dot(normalize(tangent), sun);
  float visibility = smoothstep(-0.29, 0.45, light);
  float density = exp(-altitude * 105.0);
  float haze = exp(-altitude * 195.0);
  vec3 color = vec3(0.017, 0.27, 1.0) * density + vec3(0.6, 0.9, 0.92) * haze;
  color += vec3(0.006, 0.031, 0.099) * exp(-altitude * 36.0);
  color *= 0.003 + visibility * (0.25 + 1.2 * max(light, 0.0));
  // Broad, low-intensity bloom around the brightest sunward arc.
  color += vec3(0.018, 0.055, 0.11) * pow(max(light, 0.0), 9.0) * exp(-altitude * 13.0);
  color *= 1.0 - smoothstep(0.30, 0.465, altitude);
  gl_FragColor = vec4(color, 1.0);
  #include <colorspace_fragment>
}
