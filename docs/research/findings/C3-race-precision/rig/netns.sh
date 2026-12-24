#!/bin/sh
# Client in the root namespace (10.77.0.1), target in netns "srv" (10.77.0.2): a real
# TCP path through the kernel, not loopback shortcuts. Needs CAP_NET_ADMIN.
ip netns add srv
ip link add veth-c type veth peer name veth-s
ip link set veth-s netns srv
ip addr add 10.77.0.1/24 dev veth-c; ip link set veth-c up
ip netns exec srv ip addr add 10.77.0.2/24 dev veth-s
ip netns exec srv ip link set veth-s up; ip netns exec srv ip link set lo up
