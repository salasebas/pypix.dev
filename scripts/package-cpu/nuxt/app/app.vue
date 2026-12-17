<script setup lang="ts">
import { useRequestEvent } from '#app'
import { h } from 'vue'

const request = useRequestEvent()?.node.req
const page = import.meta.server
  ? (Reflect.get(request!, 'page') ?? (await (await fetch(process.env.README_URL!)).json()))
  : {
      html: document.querySelector('#readme article')!.innerHTML,
      payload: document.querySelector('#readme script')!.textContent,
    }
const { html, payload } = page
const Data = () => h('script', { type: 'application/json', innerHTML: payload })
</script>

<template>
  <section id="readme">
    <article class="readme max-w-[70ch] lg:max-w-none px-1" dir="auto" v-html="html" />
    <Data />
  </section>
</template>
