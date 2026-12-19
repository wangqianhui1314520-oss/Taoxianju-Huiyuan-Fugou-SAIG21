<script setup>
import Shell from './Shell.vue';
</script>
<template>
  <n-message-provider>
    <n-dialog-provider>
      <Shell />
    </n-dialog-provider>
  </n-message-provider>
</template>