'use client';

const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;

type PublicEvent = '$pageview' | 'signup_clicked' | 'demo_request_submitted';

let analytics: Promise<typeof import('posthog-js').default> | undefined;

function externalReferrer() {
  if (!document.referrer) return undefined;
  const referrer = new URL(document.referrer);
  if (!['https:', 'http:'].includes(referrer.protocol) || referrer.origin === location.origin) return undefined;
  return referrer;
}

export function trackPublicEvent(event: PublicEvent) {
  if (!token || !host) return;
  const { hostname, origin, pathname } = location;
  const referrer = externalReferrer();

  analytics ??= import('posthog-js').then(({ default: posthog }) => {
    posthog.init(token, {
      api_host: host,
      autocapture: false,
      capture_pageview: false,
      capture_pageleave: false,
      capture_dead_clicks: false,
      capture_exceptions: false,
      capture_heatmaps: false,
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      person_profiles: 'never',
      persistence: 'memory',
      respect_dnt: true,
      request_batching: false,
      before_send(captured) {
        if (!captured || !['$pageview', 'signup_clicked', 'demo_request_submitted'].includes(captured.event)) return null;
        const properties = captured.properties ?? {};
        // Keep routing information and anonymous IDs without the SDK's full URL and person properties.
        return {
          event: captured.event,
          timestamp: captured.timestamp,
          uuid: captured.uuid,
          properties: {
            token: properties.token,
            distinct_id: properties.distinct_id,
            $session_id: properties.$session_id,
            $host: properties.$host,
            $pathname: properties.$pathname,
            $current_url: properties.$current_url,
            $referrer: properties.$referrer,
            $referring_domain: properties.$referring_domain,
            $process_person_profile: false,
          },
        };
      },
    });
    return posthog;
  });

  void analytics.then(posthog => {
    posthog.capture(event, {
      $host: hostname,
      $pathname: pathname,
      $current_url: origin + pathname,
      $referrer: referrer?.origin ?? '$direct',
      $referring_domain: referrer?.hostname ?? '$direct',
    });
  }).catch(() => {
    // Analytics must never interrupt public navigation or form submissions.
  });
}
